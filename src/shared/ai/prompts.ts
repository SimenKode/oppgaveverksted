// Prompts for Copilot. All AI use goes through Copilot: the program only
// writes the text the lecturer pastes into Copilot, and reads the reply the
// lecturer copies back. Long source material is split into several messages.

import type { Order, Project, QuestionType, Source, Task, TypeOrder } from '../model'
import { TYPE_LABELS, projectPoints, taskPoints } from '../model'
import type { Settings } from '../settings'
import { AI_TYPE_NAMES, taskToAi } from './schema'
import { MARKER_KEY } from './parse'
import { fmt } from '../scoring'

export interface PromptMessage {
  /** Short label shown on the copy button */
  label: string
  text: string
}

export interface PromptPlan {
  messages: PromptMessage[]
  /** Files the lecturer must attach in Copilot themselves */
  attachments: Source[]
  /** Notes for the lecturer (e.g. material was shortened) */
  notes: string[]
}

// ------------------------------------------------------------ sources

interface Block {
  title: string
  text: string
}

function sourceBlocks(project: Project, settings: Settings, notes: string[]): { blocks: Block[]; attachments: Source[] } {
  const used = project.sources.filter((s) => s.include && (s.mode === 'attach' || (s.status === 'ready' && s.text.trim())))
  const attachments = used.filter((s) => s.mode === 'attach')
  const textual = used
    .filter((s) => s.mode === 'text')
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'course' ? -1 : 1))
  const total = textual.reduce((n, s) => n + s.text.length, 0)
  const budget = settings.maxSourceChars
  const blocks = textual.map((s) => {
    let text = s.text.trim()
    if (total > budget && budget > 0) {
      const share = Math.max(1500, Math.floor((s.text.length / total) * budget))
      if (text.length > share) {
        text = text.slice(0, share) + '\n[… resten er utelatt for å holde meldingen kort …]'
        notes.push(`«${s.label}» ble forkortet til ${share.toLocaleString('nb-NO')} tegn. Legg heller ved fila i Copilot om hele teksten trengs.`)
      }
    }
    const kind = s.role === 'course' ? 'Emnebeskrivelse' : 'Pensum'
    return { title: `${kind}: ${s.label}`, text }
  })
  return { blocks, attachments }
}

function attachmentLines(att: Source[]): string {
  if (!att.length) return ''
  return (
    'Jeg har lagt ved disse filene i samtalen. Bruk dem som kildemateriale:\n' +
    att.map((s) => `- ${s.label} (${s.role === 'course' ? 'emnebeskrivelse' : 'pensum'})`).join('\n')
  )
}

/**
 * Split into messages that each fit maxMessageChars. If everything fits in
 * one, return one. Otherwise send the material first, then the task.
 */
function packMessages(head: string, blocks: Block[], task: string, settings: Settings, what: string): PromptMessage[] {
  const material = blocks.map((b) => `### ${b.title}\n${b.text}`).join('\n\n')
  const single = [head, material ? `## Kildemateriale\n\n${material}` : '', task].filter(Boolean).join('\n\n')
  if (single.length <= settings.maxMessageChars || !material) {
    return [{ label: 'Melding', text: single }]
  }
  const room = settings.maxMessageChars - 400
  const chunks: string[] = []
  let cur = ''
  for (const b of blocks) {
    let text = `### ${b.title}\n${b.text}`
    while (text.length) {
      const space = room - cur.length
      if (text.length <= space) {
        cur += (cur ? '\n\n' : '') + text
        text = ''
      } else {
        if (space < 1000 && cur) {
          chunks.push(cur)
          cur = ''
          continue
        }
        // Cut at a paragraph or sentence boundary close to the limit
        let cut = text.lastIndexOf('\n', space)
        if (cut < space * 0.6) cut = text.lastIndexOf('. ', space) + 1
        if (cut < space * 0.6) cut = space
        cur += (cur ? '\n\n' : '') + text.slice(0, cut)
        chunks.push(cur)
        cur = ''
        text = `### ${b.title} (fortsatt)\n` + text.slice(cut).trimStart()
      }
    }
  }
  if (cur) chunks.push(cur)
  const n = chunks.length
  const msgs: PromptMessage[] = chunks.map((c, i) => ({
    label: `Del ${i + 1} av ${n + 1}`,
    text:
      `Dette er del ${i + 1} av ${n} av kildematerialet til ${what}. ` +
      `Les det nøye, men ikke gjør noe med det ennå. Svar bare: «Mottatt del ${i + 1} av ${n}».\n\n` +
      c
  }))
  msgs.push({
    label: `Del ${n + 1} av ${n + 1}: oppdraget`,
    text: `${head}\n\nDu har fått kildematerialet i de ${n} forrige meldingene (del 1–${n}). Bruk alt sammen.\n\n${task}`
  })
  return msgs
}

/**
 * Copilot takes only a few files per message. Files beyond that go in short
 * messages with this text before the real one.
 */
export const FILES_ONLY_TEXT =
  'Her er flere vedlegg til oppdraget som kommer. Les dem, men ikke gjør noe med dem ennå. Svar bare: «Mottatt».'

/** Files split into groups of at most perMessage (the last group goes with the real message) */
export function fileGroups<T>(files: T[], perMessage: number): T[][] {
  const n = Math.max(1, Math.floor(perMessage))
  const out: T[][] = []
  for (let i = 0; i < files.length; i += n) out.push(files.slice(i, i + n))
  return out
}

// ------------------------------------------------------------ generation

/** Expand the order into one slot per task, in order */
export function expandOrder(order: Order): TypeOrder[] {
  return order.types.flatMap((t) => Array.from({ length: Math.max(0, t.count) }, () => ({ ...t, count: 1 })))
}

/** Tasks ordered in total (both modes) */
export function orderedTaskCount(order: Order): number {
  return order.mode === 'free' ? Math.max(0, order.free.taskCount) : expandOrder(order).length
}

export function roundCount(order: Order, settings: Settings): number {
  return Math.max(1, Math.ceil(orderedTaskCount(order) / settings.perRound))
}

function groupSlots(slots: TypeOrder[]): TypeOrder[] {
  const out: TypeOrder[] = []
  for (const s of slots) {
    const g = out.find((o) => o.type === s.type && o.points === s.points)
    if (g) g.count++
    else out.push({ ...s })
  }
  return out
}

/**
 * Principles from the owner's WISEflow author manual. They go into every
 * order so Copilot writes tasks the way the manual asks for them.
 */
const MANUAL_PRINCIPLES = [
  'Kandidaten skal ikke kunne svare vilkårlig eller krysse av for alle alternativer og få uttelling for det.',
  'Ingen oppgaver skal være tvetydige: én faglig forsvarlig tolkning, ett sett riktige svar.',
  'Oppgavene skal være selvrettende i størst mulig grad. Bruk skriveoppgaver der resonnement, drøfting eller beregning er poenget.',
  'Skriveoppgaver (essay, matematisk essay) skal gi høyere poengsum enn lukkede oppgaver (flervalg, klassifisering, fyll inn), fordi de krever mer tenking og tid.',
  'Klassifisering erstatter matchliste, sorteringsliste og «fyll ut med dra og slipp». Bruk rader og kolonner når innholdet er en tabell (f.eks. tiltak × risiko).',
  'Sammensatte oppgaver: en passasje øverst med felles informasjon (case, situasjonsbeskrivelse, data, formler), og deloppgaver a, b, c under. Passasjen gir ikke poeng.',
  'Når en graf, et diagram, et snitt eller en skisse kan løses ved å tegne, er tegneoppgave riktig type. Beregninger skrives som matematisk essay, gjerne sammen med en tegneoppgave.',
  '«fasit» er sensorveiledningen: et løsningsforslag med veiledende tekst om hvordan kandidaten oppnår ulike poengsummer. Den er for sensor og vises ikke for kandidaten under prøven.',
  'Lukkede oppgaver (flervalg, klassifisering, fyll inn, merkelappbilde) rettes automatisk med delvis treff og laveste poengsum 0; flervalg med flere riktige svar får minuspoeng for gale valg. Ikke finn på egne poengregler for dem i «fasit»: begrunn svaret i stedet.'
]

const TYPE_RULES: Record<Exclude<QuestionType, 'raw'>, (o: Order) => string[]> = {
  mcq: (o) => [
    o.correctAnswers === 'en'
      ? 'Nøyaktig ett riktig alternativ per oppgave.'
      : o.correctAnswers === 'flere'
        ? 'To eller flere riktige alternativer per oppgave.'
        : 'Bland oppgaver med ett og med flere riktige alternativer.',
    `Antall alternativer: n riktige + ${o.wrongOptionsExtra} gale (eksempel: 2 riktige gir ${2 + o.wrongOptionsExtra} alternativer). Flere gode gale alternativer gjør det vanskeligere å gjette.`,
    'Alle alternativer skal ha omtrent samme lengde, grammatiske form og presisjonsnivå. Det riktige skal ikke skille seg ut, og ingen alternativer skal overlappe eller utelukke hverandre logisk.',
    'Ikke bruk «alle de ovennevnte», «ingen av de ovennevnte», «både A og B» eller doble negasjoner.',
    o.announceCorrectCount
      ? 'Ikke skriv antall riktige svar i oppgaveteksten; programmet legger til «(n rette svar)» selv.'
      : 'Ikke oppgi antall riktige svar i oppgaveteksten.',
    'Gi hvert alternativ en kort «begrunnelse»: hvorfor det er riktig, eller hvilken misforståelse det fanger.'
  ],
  essay: (o) => [
    `Åpne spørsmål der kandidaten må forklare, drøfte, vurdere eller begrunne. Ordgrense: ${o.essayMaxWords} ord (feltet «maks_ord»); større oppgaver kan få høyere grense.`,
    'Spørsmålet må kunne besvares godt innenfor ordgrensen, og skal si tydelig hva svaret skal inneholde (f.eks. «nevn tre … og begrunn …»).',
    '«fasit» skal være et løsningsforslag med vurderingskriterier: hva som gir full, delvis og ingen uttelling.'
  ],
  mathessay: () => [
    'Beregningsoppgave der alle tall og formler kandidaten trenger, står i oppgaveteksten eller i en passasje.',
    '«fasit» skal vise hele utregningen med mellomregninger og svar med enhet, og hvordan delpoeng gis.',
    'Skriv formler som vanlig tekst (f.eks. Q = A * v, x^2, sqrt(x)).'
  ],
  chemessay: () => [
    'Oppgave med kjemiske formler eller reaksjonsligninger. All nødvendig informasjon skal stå i oppgaveteksten.',
    '«fasit» skal vise riktig ligning/utregning og hvordan delpoeng gis.'
  ],
  classification: () => [
    'Kandidaten drar elementer til riktig kolonne (og eventuelt rad). Bruk 2–4 kolonner, og rader bare når en tabell er naturlig.',
    '4–10 elementer. Hvert element hører hjemme på nøyaktig ett sted, og plasseringen skal være faglig entydig.',
    'Ta med 1–3 «feil_elementer» som ikke hører hjemme noe sted, når det gir en bedre oppgave. De blir liggende igjen uplassert i WISEflow; skriv da i oppgaveteksten at ikke alle elementene skal plasseres.',
    'Elementene skal være korte (et begrep, en formel eller en kort påstand).'
  ],
  cloze: () => [
    'En tekst med felt kandidaten fyller ut. Skriv hvert felt som [[svar]] direkte i «tekst».',
    'Variant «skriv» (standard): svarene skal være entydige og korte (ett ord, et tall eller en kort term), slik at automatisk retting fungerer. Unngå felt der synonymer også er riktige. Oppgi tall uten enhet i feltet, og skriv enheten etter feltet.',
    'Variant «rullgardin» (sett "variant": "rullgardin"): skriv riktig svar først og 2–4 troverdige gale valg etter, skilt med |, f.eks. [[grunnvann|overvann|sigevann]]. Bruk den når fagbegrepene har nære synonymer eller skrivemåten varierer.'
  ],
  imagelabel: () => [
    'Kandidaten plasserer merkelapper på et bilde. Programmet kan ikke lage bilder: beskriv i «bildebeskrivelse» nøyaktig hva bildet skal vise, slik at faglæreren kan tegne eller finne det.',
    'For hver merkelapp: «svar» (teksten) og «plassering» (hvor på bildet boksen skal stå).',
    'Variant «dra»: ta med 1–3 «feil_merkelapper». Variant «rullgardin»: gi hver boks 3–5 «valg». Variant «skriv»: kandidaten skriver svaret selv.'
  ],
  drawing: () => [
    'Kandidaten tegner eller skisserer (f.eks. graf, snitt, prinsippskisse, plassering på kart). Beskriv eventuelt bakgrunnsbilde i «bildebeskrivelse».',
    '«fasit» skal beskrive en riktig tegning og hva som gir uttelling.'
  ],
  fileupload: () => ['Kandidaten laster opp en fil. Si tydelig i oppgaveteksten hva fila skal inneholde og hvilket format.'],
  passage: () => [
    'Passasje er en felles informasjonstekst øverst i en sammensatt oppgave (a, b, c …). Den gir ikke poeng.',
    'Bruk den som første del i «deler», etterfulgt av deloppgavene. Gi deloppgavene ulike typer når det passer (f.eks. flervalg + essay + tegning).'
  ]
}

const EXAMPLES: Record<Exclude<QuestionType, 'raw'>, Record<string, unknown>> = {
  mcq: {
    type: 'flervalg',
    oppgavetekst: 'Hvilke påstander om … er riktige?',
    poeng: 1,
    alternativer: [
      { tekst: '…', riktig: true, begrunnelse: '…' },
      { tekst: '…', riktig: false, begrunnelse: '…' }
    ],
    fasit: 'Riktig: … fordi … (kilde, kap. …)'
  },
  essay: { type: 'essay', oppgavetekst: 'Forklar …', poeng: 2, maks_ord: 150, fasit: 'Løsningsforslag: … Full uttelling: … Delvis: … Ingen: …' },
  mathessay: { type: 'matematisk_essay', oppgavetekst: 'Beregn …', poeng: 2, maks_ord: 0, fasit: 'Utregning: … Svar: … Delpoeng: …' },
  chemessay: { type: 'kjemisk_essay', oppgavetekst: 'Skriv reaksjonsligningen for …', poeng: 2, maks_ord: 0, fasit: '…' },
  classification: {
    type: 'klassifisering',
    oppgavetekst: 'Plasser … i riktig kategori.',
    poeng: 1,
    kolonner: ['Kategori A', 'Kategori B'],
    rader: [],
    plasseringer: [
      { element: '…', kolonne: 'Kategori A' },
      { element: '…', kolonne: 'Kategori B' }
    ],
    feil_elementer: ['…'],
    fasit: '…'
  },
  cloze: { type: 'fyll_inn', oppgavetekst: 'Fyll inn det som mangler.', poeng: 1, tekst: 'Vann koker ved [[100]] °C ved havnivå.', fasit: '…' },
  imagelabel: {
    type: 'merkelappbilde',
    variant: 'dra',
    oppgavetekst: 'Plasser riktig betegnelse på figuren.',
    poeng: 1,
    bildebeskrivelse: 'Snitt av … sett fra siden, med …',
    merkelapper: [{ svar: '…', plassering: 'øverst til venstre, ved …' }],
    feil_merkelapper: ['…'],
    fasit: '…'
  },
  drawing: { type: 'tegning', oppgavetekst: 'Tegn …', poeng: 1, bildebeskrivelse: '…', fasit: '…' },
  fileupload: { type: 'filopplasting', oppgavetekst: 'Last opp …', poeng: 1, maks_filer: 1, fasit: '…' },
  passage: { type: 'passasje', overskrift: 'Oppgaveinformasjon', innhold: 'Felles informasjon for deloppgavene …' }
}

function schemaExample(types: QuestionType[], composite: boolean): string {
  const wanted = [...new Set(types)].filter((t): t is Exclude<QuestionType, 'raw'> => t !== 'raw')
  const tasks: Record<string, unknown>[] = wanted
    .filter((t) => t !== 'passage')
    .map((t) => ({ tittel: 'Tema - Underemne', tema: 'Tema i emnet', deler: [EXAMPLES[t]] }))
  if (composite || wanted.includes('passage')) {
    const parts: unknown[] = [EXAMPLES.passage]
    const sub = wanted.filter((t) => t !== 'passage').slice(0, 2)
    for (const t of sub.length ? sub : (['essay'] as const)) parts.push(EXAMPLES[t])
    tasks.push({ tittel: 'Tema - Case', tema: '…', deler: parts })
  }
  return JSON.stringify({ [MARKER_KEY]: 'oppgaver', oppgaver: tasks }, null, 2)
}

function courseName(p: Project): string {
  // The default name of a new quiz says nothing about the course
  const title = /^ny (prøve|quiz)$/i.test(p.title.trim()) ? '' : p.title.trim()
  const name = [p.courseCode, title].filter(Boolean).join(' ')
  return name ? `emnet ${name}` : 'emnet'
}

interface RoundSpec {
  lines: string[]
  types: QuestionType[]
  composite: boolean
  label: string
  /** For the lecturer, shown in the Copilot window */
  notes?: string[]
}

/** Every task in a round gets at least this much, so a written task never ends up with 0 points */
const MIN_POINTS_PER_TASK = 0.5

function typesRound(project: Project, settings: Settings, round: number): RoundSpec {
  const o = project.order
  const slots = expandOrder(o)
  const rounds = Math.max(1, Math.ceil(slots.length / settings.perRound))
  const r = Math.min(Math.max(0, round), rounds - 1)
  const mine = groupSlots(slots.slice(r * settings.perRound, (r + 1) * settings.perRound))
  const total = mine.reduce((n, t) => n + t.count, 0)
  const lines = [`Lag ${total} oppgave${total === 1 ? '' : 'r'}${rounds > 1 ? ` (runde ${r + 1} av ${rounds})` : ''}:`]
  for (const t of mine) lines.push(`- ${t.count} × ${TYPE_LABELS[t.type]}, ${fmt(t.points)} poeng hver`)
  return { lines, types: mine.map((t) => t.type), composite: mine.some((t) => t.type === 'passage'), label: rounds > 1 ? `runde ${r + 1} av ${rounds}` : '' }
}

function freeRound(project: Project, settings: Settings): RoundSpec {
  const f = project.order.free
  const haveTasks = project.tasks.length
  const havePoints = projectPoints(project)
  const leftTasks = Math.max(1, f.taskCount - haveTasks)
  const leftPoints = Math.max(0, f.totalPoints - havePoints)
  const now = Math.min(settings.perRound, leftTasks)
  const last = now >= leftTasks
  const share = last ? leftPoints : Math.round(((leftPoints * now) / leftTasks) * 4) / 4
  // Earlier rounds may have used up the points; then Copilot gets a sensible minimum, and the lecturer is told
  const floor = now * MIN_POINTS_PER_TASK
  const points = Math.max(share, floor)
  const notes: string[] = []
  if (share < floor)
    notes.push(
      `Prøven har allerede ${fmt(havePoints)} av ${fmt(f.totalPoints)} poeng. De ${now} nye oppgavene får derfor ca. ${fmt(points)} poeng, og totalsummen blir høyere enn bestilt. Juster poengene i oppgavelista etterpå.`
    )
  const haveComposite = project.tasks.filter((t) => t.parts.length > 1).length
  const compositeLeft = Math.max(0, f.compositeCount - haveComposite)
  const composite = Math.min(now, last ? compositeLeft : Math.round((compositeLeft * now) / leftTasks))
  const types = f.allowedTypes.length ? f.allowedTypes : (['mcq', 'essay'] as QuestionType[])
  const lines: string[] = []
  lines.push(
    `Prøven skal til slutt ha ca. ${f.taskCount} oppgaver og til sammen ${fmt(f.totalPoints)} poeng.` +
      (haveTasks ? ` Den har nå ${haveTasks} oppgaver og ${fmt(havePoints)} poeng.` : '')
  )
  lines.push(
    `Lag nå ${now} oppgave${now === 1 ? '' : 'r'} som til sammen gir ${last ? 'nøyaktig' : 'ca.'} ${fmt(points)} poeng` +
      (last ? ', slik at prøven får riktig totalsum.' : '.')
  )
  lines.push(`Velg selv en variert blanding av disse typene: ${types.map((t) => TYPE_LABELS[t]).join(', ')}.`)
  if (composite === 0) lines.push('Lag bare enkle oppgaver med én del hver, uten passasje og deloppgaver.')
  if (composite > 0)
    lines.push(
      `${composite} av oppgavene skal være større, sammensatte oppgaver: en passasje med et realistisk case eller felles data øverst, og 2–4 deloppgaver (a, b, c) av ulike typer. De sammensatte oppgavene skal gi flere poeng enn de enkle.`
    )
  lines.push('Fordel poengene etter hvor mye tid og tenking oppgaven krever. Bruk poeng i steg på 0,25. Enkle lukkede oppgaver gir typisk 0,5–1 poeng; skriveoppgaver og sammensatte oppgaver mer.')
  if (last && share >= floor)
    lines.push(
      `Kontroller før du svarer: summen av «poeng» for alle deler i svaret skal være nøyaktig ${fmt(points)}, ellers får prøven feil totalsum.`
    )
  lines.push('Dekk ulike deler av kildematerialet, og unngå at to oppgaver spør om det samme.')
  return {
    notes,
    lines,
    types: composite > 0 && !types.includes('passage') ? [...types, 'passage'] : types,
    composite: composite > 0,
    label: ''
  }
}

export function buildGenerationPlan(project: Project, settings: Settings, round = 0): PromptPlan {
  const notes: string[] = []
  const o = project.order
  const spec = o.mode === 'free' ? freeRound(project, settings) : typesRound(project, settings, round)
  notes.push(...(spec.notes ?? []))
  const { blocks, attachments } = sourceBlocks(project, settings, notes)
  if (!blocks.length && !attachments.length) notes.push('Ingen kilder er tatt med. Legg til emnebeskrivelse og pensum for bedre oppgaver.')

  const head = [
    '# Oppgaveverksted: bestilling av oppgaver',
    `Du er en erfaren faglærer og eksamensforfatter ved et norsk universitet. Du skal lage oppgaver til en digital prøve i ${courseName(project)}${project.semester ? ` (${project.semester})` : ''}. Prøven gjennomføres i WISEflow (FLOWmulti), og oppgavene kan også brukes i Canvas.`,
    'Tenk grundig gjennom faginnholdet før du svarer. Kontroller at hver fasit er faglig riktig ut fra kildematerialet, og at ingen gale alternativer også kan forsvares som riktige.',
    'Svar alltid med JSON-kodeblokken som er beskrevet nederst, uten å stille spørsmål tilbake. Mangler noe av kildematerialet, lager du oppgavene ut fra emnet og vanlig pensum på nivået. Ikke bruk Copilots egne quiz-, kort- eller sidevisninger; svaret skal være ren tekst med én kodeblokk.',
    attachmentLines(attachments)
  ]
    .filter(Boolean)
    .join('\n\n')

  const existing = project.tasks.filter((t) => t.title.trim())
  const lines: string[] = []
  lines.push('## Bestilling')
  lines.push(...spec.lines)
  lines.push('')
  lines.push(`Taksonominivå (Bloom): ${o.levels.join(', ') || 'blandet'}. Fordel oppgavene på disse nivåene.`)
  lines.push(`Vanskegrad: ${o.difficulty}.`)
  if (o.audience.trim()) lines.push(`Målgruppe: ${o.audience.trim()}.`)
  lines.push(`Språk i oppgavene: ${o.language}.`)
  if (o.focus.trim()) lines.push(`Faglig fokus: ${o.focus.trim()}`)
  if (o.extra.trim()) lines.push(`Tilleggsønsker fra faglæreren: ${o.extra.trim()}`)
  if (existing.length) {
    lines.push('')
    lines.push('Disse oppgavene finnes allerede. Ikke lag oppgaver som overlapper med dem:')
    for (const t of existing.slice(0, 80)) lines.push(`- ${t.title} (${fmt(taskPoints(t))} p)`)
  }

  lines.push('')
  lines.push('## Prinsipper for gode oppgaver')
  for (const p of MANUAL_PRINCIPLES) lines.push(`- ${p}`)
  lines.push(
    [
      '- Hver oppgave skal måle et læringsutbytte fra emnebeskrivelsen og bygge på kildematerialet. Ikke spør om detaljer som ikke står i kildene.',
      '- Ingen hint i formuleringene (gjentatte ord fra spørsmålet, grammatiske signaler, det lengste alternativet er riktig o.l.).',
      '- Skriv kort og presist, med det samme fagspråket som kildene bruker. Bruk gjerne realistiske situasjoner fra yrket.',
      '- Vis i «fasit» til kilden (dokument og kapittel eller side når det er mulig).',
      '- Tittel: «Tema - Underemne», f.eks. «Grunnforurensning - Tiltaksplan».'
    ].join('\n')
  )
  lines.push('')
  lines.push('## Krav per oppgavetype')
  for (const t of [...new Set(spec.types)]) {
    if (t === 'raw') continue
    lines.push(`### ${TYPE_LABELS[t]} (type «${AI_TYPE_NAMES[t]}»)`)
    for (const rule of TYPE_RULES[t](o)) lines.push(`- ${rule}`)
  }
  if (spec.types.includes('mcq') && o.distractorQuality.trim()) {
    lines.push('')
    lines.push(`Om de gale alternativene: ${o.distractorQuality.trim()}`)
  }

  lines.push('')
  lines.push('## Svarformat')
  lines.push(
    'Svar med nøyaktig én kodeblokk merket json og ingen tekst før eller etter. ' +
      'JSON-en skal ha samme oppbygging som malen under. Feltet «' +
      MARKER_KEY +
      '» skal stå med verdien «oppgaver». Hver oppgave har «tittel», «tema» og en liste «deler»: én del for vanlige oppgaver, passasje + deloppgaver for sammensatte. ' +
      '«poeng» er et tall større enn 0 for alle deler unntatt passasjen (bruk punktum som desimaltegn). Skriveoppgaver (essay, matematisk og kjemisk essay, tegning og filopplasting) skal aldri ha 0 poeng. Skriv vanlig tekst (ingen HTML eller Markdown) i alle felt. Bruk bare typene som er nevnt i bestillingen.'
  )
  lines.push('```json\n' + schemaExample(spec.types, spec.composite) + '\n```')

  const messages = packMessages(head, blocks, lines.join('\n'), settings, 'en oppgavebestilling')
  return { messages, attachments, notes }
}

// ------------------------------------------------------------ quality check

/** The two kinds of remarks, kept apart in every reply */
const REMARK_KINDS =
  'Skill mellom to slags merknader. Faglige merknader gjelder faglig innhold, korrekthet, fasit og sensorveiledning, kildebruk og nivå. ' +
  'Oppgavestrukturelle merknader gjelder oppgavetype, gale alternativer, formulering og språk, poeng og oppsett i WISEflow. ' +
  'Hver merknad skal stå under riktig slag. «problemer» er det som er galt eller svakt, «forslag» er konkrete endringer. ' +
  'Ikke skriv ros eller bekreftelser i listene; la dem være tomme når alt er i orden.'

/** Tasks as JSON, numbered as in the quiz (all = the whole quiz, for numbering) */
export function numberedTasksJson(tasks: Task[], all: Task[] = tasks): string {
  return JSON.stringify(
    { oppgaver: tasks.map((t, i) => ({ nr: all.indexOf(t) >= 0 ? all.indexOf(t) + 1 : i + 1, ...taskToAi(t) })) },
    null,
    1
  )
}

export function buildReviewPlan(project: Project, settings: Settings, tasks: Task[] = project.tasks): PromptPlan {
  const notes: string[] = []
  const { blocks, attachments } = settings.sourcesInReview
    ? sourceBlocks(project, settings, notes)
    : { blocks: [] as Block[], attachments: [] as Source[] }
  const o = project.order

  const head = [
    '# Oppgaveverksted: kvalitetskontroll',
    `Du er en erfaren sensor og fagfelle i ${courseName(project)}. Du skal kvalitetssikre et oppgavesett før det brukes på en digital prøve i WISEflow eller Canvas.`,
    'Vær grundig og kritisk. Tenk gjennom hver oppgave som en svak, en middels og en sterk student ville gjort, før du svarer.',
    attachmentLines(attachments)
  ]
    .filter(Boolean)
    .join('\n\n')

  const lines: string[] = []
  lines.push('## Kontroller hver oppgave')
  lines.push(REMARK_KINDS)
  lines.push('')
  lines.push('### Faglig')
  lines.push(
    [
      '1. Faglig korrekthet: Er fasiten riktig og fullstendig? Kan noen gale alternativer forsvares som riktige, eller er noen riktige egentlig gale?',
      '2. Kildene: Stemmer oppgaven og fasiten med pensum og emnebeskrivelsen?',
      '3. Nivå: Passer oppgaven til læringsutbyttet og ønsket nivå' +
        (o.levels.length ? ` (${o.levels.join(', ')}, vanskegrad ${o.difficulty})` : '') +
        '?',
      '4. Fasit og sensorveiledning: Er den god nok til at en annen sensor kan rette likt?'
    ].join('\n')
  )
  lines.push('### Oppgavestruktur')
  lines.push(
    [
      '5. Oppgavetype: Er typen riktig for det som skal måles (f.eks. tegning i stedet for essay, klassifisering i stedet for flere flervalg)?',
      `6. Gale alternativer i flervalg: Er de troverdige? Har de samme lengde og form som de riktige? Er det n + ${o.wrongOptionsExtra} alternativer for n riktige? Gir noe formuleringen svaret bort?`,
      '7. Entydighet og formulering: Kan oppgaven tolkes på mer enn én måte? Er teksten klar og kort, uten unødvendig vanskelige ord? Rettskriving?',
      '8. Poeng: Er vektingen rimelig (skriveoppgaver bør gi mer enn lukkede oppgaver)? Kan noen få poeng ved å gjette eller krysse av for alt?',
      '9. Oppsett i WISEflow: Er plasseringene i klassifisering og svarene i fyll-inn entydige for automatisk retting? Passer delene sammen i en sammensatt oppgave?'
    ].join('\n')
  )
  const part = tasks.length < project.tasks.length
  lines.push(
    part
      ? `Du kontrollerer ${tasks.length} av prøvens ${project.tasks.length} oppgaver. Hele prøven gir ${fmt(projectPoints(project))} poeng; poengsummen for disse oppgavene alene er ikke prøvens totalsum.`
      : `Prøven har ${project.tasks.length} oppgaver og gir ${fmt(projectPoints(project))} poeng til sammen.`
  )
  lines.push('Teksten «(n rette svar)» i flervalg legges til av programmet og vises for kandidaten.')
  lines.push(
    'Feltet «poenggivning» viser hvordan WISEflow retter delen automatisk. I klassifisering kan «feil_elementer» bli liggende uplassert; det er slik WISEflow fungerer og ikke en feil i seg selv.'
  )
  lines.push(
    part
      ? 'Vurder også disse oppgavene samlet: variasjon og overlapp.'
      : 'Vurder også settet som helhet: dekning av emnet, variasjon, overlapp mellom oppgaver og samlet arbeidsmengde.'
  )
  lines.push('')
  lines.push('## Svarformat')
  lines.push(
    `Svar med nøyaktig én kodeblokk merket json og ingen tekst før eller etter. Feltet «${MARKER_KEY}» skal ha verdien «kontroll». ` +
      'Ta med alle oppgavene i «oppgaver», også de som er i orden (alvorlighet «ok»). ' +
      'Legg faglige merknader i «faglig» og oppgavestrukturelle i «struktur», med tomme lister når det ikke er noe å si. ' +
      'Når en oppgave har problemer du kan rette, legg en forbedret versjon i «revidert», med samme oppbygging som oppgaven du fikk (tittel, tema, deler). ' +
      'Skriv vanlig tekst uten HTML eller Markdown.'
  )
  lines.push(
    '```json\n' +
      JSON.stringify(
        {
          [MARKER_KEY]: 'kontroll',
          helhetsvurdering: 'Kort vurdering av hele settet …',
          samlet_nivå: 'god | middels | svak',
          oppgaver: [
            {
              nr: 1,
              tittel: '…',
              alvorlighet: 'ok | mindre | alvorlig',
              faglig: { alvorlighet: 'ok | mindre | alvorlig', problemer: ['…'], forslag: ['…'] },
              struktur: { alvorlighet: 'ok | mindre | alvorlig', problemer: ['…'], forslag: ['…'] },
              revidert: { tittel: '…', tema: '…', deler: ['… samme format som i oppgavesettet …'] }
            }
          ]
        },
        null,
        2
      ) +
      '\n```'
  )
  lines.push('')
  lines.push(`## Oppgavesettet (${tasks.length} oppgaver)`)
  lines.push('Feltet «fasit» er sensorens fasit og vises ikke for kandidaten.')
  lines.push('```json\n' + numberedTasksJson(tasks, project.tasks) + '\n```')

  const messages = packMessages(head, blocks, lines.join('\n'), settings, 'en kvalitetskontroll')
  // The task list itself may exceed one message; warn rather than split JSON.
  const last = messages[messages.length - 1]
  if (last.text.length > settings.maxMessageChars) {
    notes.push(
      `Meldingen med oppgavesettet er ${last.text.length.toLocaleString('nb-NO')} tegn, over grensen på ${settings.maxMessageChars.toLocaleString('nb-NO')}. Kontroller færre oppgaver om gangen (velg dem i lista).`
    )
  }
  return { messages, attachments, notes }
}

// ------------------------------------------------------------ revise / make again as another type

/**
 * Ask Copilot to revise the tasks, or make them again as another type. The
 * reply holds one task per task sent, with "nr" as in the quiz and a list of
 * what changed, sorted into academic and structural changes.
 */
export function buildRevisePlan(project: Project, settings: Settings, tasks: Task[], wish: string, newType?: QuestionType): PromptPlan {
  const notes: string[] = []
  const { blocks, attachments } = settings.sourcesInReview
    ? sourceBlocks(project, settings, notes)
    : { blocks: [] as Block[], attachments: [] as Source[] }
  const many = tasks.length > 1
  const head = [
    newType ? '# Oppgaveverksted: lag oppgaver på nytt som en annen type' : '# Oppgaveverksted: revider oppgaver',
    `Du er en erfaren faglærer og eksamensforfatter i ${courseName(project)}. Prøven gjennomføres i WISEflow (FLOWmulti).`,
    attachmentLines(attachments)
  ]
    .filter(Boolean)
    .join('\n\n')
  const lines: string[] = []
  lines.push('## Oppdraget')
  if (newType && newType !== 'raw') {
    lines.push(
      `Lag ${many ? 'hver av oppgavene' : 'oppgaven'} under på nytt som ${TYPE_LABELS[newType].toLowerCase()} (type «${AI_TYPE_NAMES[newType]}»). ` +
        'Behold læringsutbyttet, temaet og poengsummen. Skriv ny oppgavetekst og ny fasit som passer til den nye typen. En sammensatt oppgave kan beholde passasjen.'
    )
    lines.push(`### Krav til ${TYPE_LABELS[newType]}`)
    for (const rule of TYPE_RULES[newType](project.order)) lines.push(`- ${rule}`)
  } else {
    lines.push(`Forbedre ${many ? 'oppgavene' : 'oppgaven'} under. Behold oppgavetypen med mindre ønsket sier noe annet.`)
  }
  if (wish.trim()) lines.push(`Hva faglæreren ønsker: ${wish.trim()}`)
  else if (!newType) lines.push('Gjør oppgaven tydeligere og faglig sterkere, med bedre gale alternativer og en god fasit.')
  lines.push('Kontroller at fasiten er faglig riktig ut fra kildene.')
  lines.push('')
  lines.push('## Prinsipper')
  for (const p of MANUAL_PRINCIPLES) lines.push(`- ${p}`)
  lines.push('')
  lines.push('## Svarformat')
  lines.push(
    `Svar med nøyaktig én kodeblokk merket json og ingen tekst før eller etter, med «${MARKER_KEY}»: «oppgaver» og én oppgave per oppgave du fikk i lista «oppgaver». ` +
      'Behold «nr». Skriv i «endringer» hva du endret, med faglige endringer (innhold, korrekthet, fasit) i «faglig» og oppgavestrukturelle endringer (type, alternativer, formulering, poeng, oppsett i WISEflow) i «struktur». ' +
      'Skriv vanlig tekst uten HTML eller Markdown.'
  )
  const example: Record<string, unknown> = {
    nr: 1,
    tittel: '…',
    tema: '…',
    deler: [newType && newType !== 'raw' ? EXAMPLES[newType] : '… samme format som oppgaven du fikk …'],
    endringer: { faglig: ['…'], struktur: ['…'] }
  }
  lines.push('```json\n' + JSON.stringify({ [MARKER_KEY]: 'oppgaver', oppgaver: [example] }, null, 2) + '\n```')
  lines.push('')
  lines.push(`## ${many ? `Oppgavene (${tasks.length})` : 'Oppgaven'}`)
  lines.push('Feltet «fasit» er sensorens fasit og vises ikke for kandidaten.')
  lines.push('```json\n' + numberedTasksJson(tasks, project.tasks) + '\n```')
  const messages = packMessages(head, blocks, lines.join('\n'), settings, newType ? 'nye oppgaver' : 'en revisjon')
  return { messages, attachments, notes }
}

// ------------------------------------------------------------ academic approval

const APPROVAL_FORMAT = (task: Task, all: Task[]): string =>
  '```json\n' +
  JSON.stringify(
    {
      [MARKER_KEY]: 'godkjenning',
      oppgaver: [
        {
          nr: all.indexOf(task) + 1,
          tittel: '…',
          vurdering: 'godkjent | godkjent med merknader | ikke godkjent',
          faglig: { alvorlighet: 'ok | mindre | alvorlig', problemer: ['…'], forslag: ['…'] },
          struktur: { alvorlighet: 'ok | mindre | alvorlig', problemer: ['…'], forslag: ['…'] },
          revidert: null
        }
      ]
    },
    null,
    2
  ) +
  '\n```'

/**
 * Academic approval runs in its own conversation, one task per message. The
 * first message explains the job (and carries the sources); the later ones
 * only send the next task.
 */
export function buildApprovalPlan(project: Project, settings: Settings, task: Task, index: number, count: number): PromptPlan {
  const notes: string[] = []
  const taskJson = '```json\n' + numberedTasksJson([task], project.tasks) + '\n```'
  if (index > 0) {
    const text = [
      `# Oppgaveverksted: faglig godkjenning, oppgave ${index + 1} av ${count}`,
      'Samme jobb og samme svarformat som før. Vurder denne oppgaven alene.',
      APPROVAL_FORMAT(task, project.tasks),
      '## Oppgaven',
      taskJson
    ].join('\n\n')
    return { messages: [{ label: 'Melding', text }], attachments: [], notes }
  }
  const { blocks, attachments } = sourceBlocks(project, settings, notes)
  const head = [
    '# Oppgaveverksted: faglig godkjenning',
    `Du er faglig ansvarlig og fagfelle i ${courseName(project)}. Jobben din i denne samtalen er å faglig godkjenne oppgaver til en digital prøve i WISEflow, én og én. Jeg sender én oppgave per melding${count > 1 ? `, ${count} i alt` : ''}.`,
    'Tenk grundig gjennom faginnholdet før du svarer. Vurder oppgaven som en svak, en middels og en sterk student ville løst den.',
    attachmentLines(attachments)
  ]
    .filter(Boolean)
    .join('\n\n')
  const lines: string[] = []
  lines.push('## Slik vurderer du')
  lines.push(
    [
      '- Er oppgaven faglig riktig, og stemmer den med pensum og emnebeskrivelsen?',
      '- Er fasiten riktig og fullstendig? Er alle riktige svar merket riktige, og er de gale alternativene faktisk gale?',
      '- Har oppgaven én faglig forsvarlig tolkning?',
      '- Måler den et læringsutbytte i emnet, på et rimelig nivå?',
      '- Kan en annen sensor rette likt ut fra fasiten og sensorveiledningen?'
    ].join('\n')
  )
  lines.push(
    '«vurdering» bygger bare på det faglige: «godkjent» når oppgaven kan brukes som den er, «godkjent med merknader» når den kan brukes, men bør forbedres, og «ikke godkjent» når den har faglige feil.'
  )
  lines.push(REMARK_KINDS + ' Oppgavestrukturelle merknader avgjør ikke godkjenningen.')
  lines.push('La «revidert» være null, med mindre oppgaven ikke kan godkjennes og du kan rette den. Da legger du en rettet versjon der, med samme oppbygging som oppgaven (tittel, tema, deler).')
  lines.push('Teksten «(n rette svar)» i flervalg legges til av programmet. Feltet «poenggivning» viser hvordan WISEflow retter delen automatisk.')
  lines.push('')
  lines.push('## Svarformat')
  lines.push(
    `Svar på hver melding med nøyaktig én kodeblokk merket json og ingen tekst før eller etter. Feltet «${MARKER_KEY}» skal ha verdien «godkjenning». Skriv vanlig tekst uten HTML eller Markdown.`
  )
  lines.push(APPROVAL_FORMAT(task, project.tasks))
  lines.push('')
  lines.push(`## Oppgave 1 av ${count}`)
  lines.push('Feltet «fasit» er sensorens fasit og vises ikke for kandidaten.')
  lines.push(taskJson)
  const messages = packMessages(head, blocks, lines.join('\n'), settings, 'en faglig godkjenning')
  return { messages, attachments, notes }
}
