// The JSON format Copilot is asked to answer in, and conversion to and from
// the program's model. Keys and type names are Norwegian so the lecturer can
// read the JSON if they look at it. Parsing is forgiving: language models
// rename keys, drop fields and mix types, so everything is normalised here.

import type {
  ClassificationPart,
  ImageLabelPart,
  McqPart,
  Part,
  QuestionType,
  Task
} from '../model'
import { TYPE_LABELS, clozeBlanks, mcqStimulus, newPart, uid } from '../model'
import { htmlToText, looksLikeHtml, toHtml } from '../html'
import { describeScoring } from '../scoring'

export const AI_TYPE_NAMES: Record<Exclude<QuestionType, 'raw'>, string> = {
  mcq: 'flervalg',
  essay: 'essay',
  mathessay: 'matematisk_essay',
  chemessay: 'kjemisk_essay',
  classification: 'klassifisering',
  cloze: 'fyll_inn',
  imagelabel: 'merkelappbilde',
  drawing: 'tegning',
  fileupload: 'filopplasting',
  passage: 'passasje'
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  flervalg: 'mcq',
  mcq: 'mcq',
  multiple_choice: 'mcq',
  'blokk-ui': 'mcq',
  essay: 'essay',
  tekst: 'essay',
  matematisk_essay: 'mathessay',
  matematiskessay: 'mathessay',
  math_essay: 'mathessay',
  kjemisk_essay: 'chemessay',
  kjemiskessay: 'chemessay',
  chemistry_essay: 'chemessay',
  klassifisering: 'classification',
  classification: 'classification',
  matchliste: 'classification',
  sortering: 'classification',
  fyll_inn: 'cloze',
  fyll_inn_tekst: 'cloze',
  cloze: 'cloze',
  merkelappbilde: 'imagelabel',
  image_label: 'imagelabel',
  tegning: 'drawing',
  drawing: 'drawing',
  filopplasting: 'fileupload',
  filopplastning: 'fileupload',
  fileupload: 'fileupload',
  passasje: 'passage',
  passage: 'passage'
}

type J = Record<string, unknown>
const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'object' ? '' : String(v))
const n = (v: unknown, d: number): number => {
  const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(x) ? x : d
}
const a = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const b = (v: unknown): boolean => v === true || v === 'true' || v === 'ja' || v === 1

/** Pick the first present key (models vary key names) */
function pick(o: J, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k]
  return undefined
}

export function resolveType(v: unknown): QuestionType | null {
  const key = s(v)
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_')
  return TYPE_ALIASES[key] ?? TYPE_ALIASES[key.replace(/_/g, '')] ?? null
}

// ------------------------------------------------------------ AI → model

export function aiPartToPart(o: J, warnings: string[], where: string): Part | null {
  const type = resolveType(pick(o, 'type', 'oppgavetype'))
  if (!type || type === 'raw') {
    warnings.push(`${where}: ukjent oppgavetype «${s(o.type)}», hoppet over.`)
    return null
  }
  const stimulus = toHtml(s(pick(o, 'oppgavetekst', 'tekst_til_kandidat', 'spørsmål', 'stimulus', 'question')))
  const answerKey = s(pick(o, 'fasit', 'sensorveiledning', 'løsningsforslag', 'answer_key'))
  const points = n(pick(o, 'poeng', 'points', 'maks_poeng'), type === 'passage' ? 0 : 1)
  const part = newPart(type, points)
  if (type !== 'passage' && !(points > 0)) warnings.push(`${where}: Copilot ga 0 poeng til en del av typen ${TYPE_LABELS[type]}. Sett poeng i oppgavelista før du eksporterer.`)
  part.stimulus = stimulus
  part.answerKey = answerKey
  switch (part.type) {
    case 'mcq': {
      const opts = a(pick(o, 'alternativer', 'svaralternativer', 'options'))
      part.options = opts.map((x) => {
        const oo = (typeof x === 'string' ? { tekst: x } : x) as J
        return {
          id: uid(),
          text: s(pick(oo, 'tekst', 'text', 'label')),
          correct: b(pick(oo, 'riktig', 'correct', 'korrekt')),
          rationale: s(pick(oo, 'begrunnelse', 'forklaring', 'rationale')) || undefined
        }
      })
      if (!part.options.some((x) => x.correct)) warnings.push(`${where}: flervalg uten riktig svar.`)
      const ann = pick(o, 'oppgi_antall_riktige', 'announce_correct_count')
      if (ann !== undefined) part.announceCorrectCount = b(ann)
      // "(2 rette svar)" in the text: the program adds it itself, so take it out
      const note = /\s*\(\s*\d+\s+rett(?:e)?\s+svar\s*\)\s*/i
      if (note.test(htmlToText(part.stimulus))) {
        part.stimulus = toHtml(htmlToText(part.stimulus).replace(note, ' ').trim())
        part.announceCorrectCount = true
      }
      break
    }
    case 'essay':
    case 'mathessay':
    case 'chemessay': {
      const mw = pick(o, 'maks_ord', 'ordgrense', 'max_words')
      if (mw !== undefined) part.maxWords = Math.max(0, Math.round(n(mw, part.maxWords)))
      part.showWordCount = part.maxWords > 0
      break
    }
    case 'classification': {
      fillClassification(part, o, warnings, where)
      break
    }
    case 'cloze': {
      part.text = s(pick(o, 'tekst', 'text', 'mal', 'template'))
      part.variant = /rull|drop/i.test(s(pick(o, 'variant'))) || /\[\[[^\]]*\|/.test(part.text) ? 'dropdown' : 'text'
      if (!clozeBlanks(part.text).length) warnings.push(`${where}: fyll-inn-tekst uten [[svar]]-felt.`)
      part.caseSensitive = b(pick(o, 'skill_store_små', 'case_sensitive'))
      break
    }
    case 'imagelabel': {
      fillImageLabel(part, o)
      warnings.push(`${where}: merkelappbilde trenger et bilde og plassering av boksene før eksport.`)
      break
    }
    case 'drawing': {
      part.imageDescription = s(pick(o, 'bildebeskrivelse', 'bakgrunnsbilde', 'image_description'))
      break
    }
    case 'fileupload': {
      part.maxFiles = Math.max(1, Math.round(n(pick(o, 'maks_filer', 'max_files'), 1)))
      break
    }
    case 'passage': {
      part.heading = s(pick(o, 'overskrift', 'heading')) || 'Oppgaveinformasjon'
      const content = s(pick(o, 'innhold', 'content'))
      if (content) part.stimulus = toHtml(content)
      part.points = 0
      break
    }
  }
  return part
}

function fillClassification(part: ClassificationPart, o: J, warnings: string[], where: string): void {
  part.columns = a(pick(o, 'kolonner', 'columns', 'kategorier')).map(s).filter(Boolean)
  part.rows = a(pick(o, 'rader', 'rows')).map(s).filter(Boolean)
  if (!part.columns.length) part.columns = ['Kategori']
  const cols = part.columns.length
  const rows = Math.max(1, part.rows.length)
  part.cells = Array.from({ length: cols * rows }, () => [])
  part.items = []
  const add = (text: string): string => {
    const found = part.items.find((i) => i.text === text)
    if (found) return found.id
    const id = uid()
    part.items.push({ id, text })
    return id
  }
  const norm = (x: string) => x.toLowerCase().trim()
  for (const raw of a(pick(o, 'plasseringer', 'placements', 'fasit_plassering'))) {
    const p = raw as J
    const text = s(pick(p, 'element', 'tekst', 'item'))
    if (!text) continue
    const colName = s(pick(p, 'kolonne', 'column', 'kategori'))
    const rowName = s(pick(p, 'rad', 'row'))
    const c = part.columns.findIndex((x) => norm(x) === norm(colName))
    const r = part.rows.length ? part.rows.findIndex((x) => norm(x) === norm(rowName)) : 0
    if (c < 0 || r < 0) {
      warnings.push(`${where}: fant ikke plass for «${text}» (${rowName ? rowName + ' / ' : ''}${colName}).`)
      add(text)
      continue
    }
    part.cells[r * cols + c].push(add(text))
  }
  for (const d of a(pick(o, 'feil_elementer', 'distraktorer', 'distractors'))) {
    const text = s(d)
    if (text) add(text)
  }
}

function fillImageLabel(part: ImageLabelPart, o: J): void {
  const v = s(pick(o, 'variant'))
  part.variant = /rull|drop/i.test(v) ? 'dropdown' : /skriv|text|tekst/i.test(v) ? 'text' : 'drag'
  part.imageDescription = s(pick(o, 'bildebeskrivelse', 'image_description'))
  const labels = a(pick(o, 'merkelapper', 'labels', 'bokser'))
  part.containers = labels.map((x, i) => {
    const l = (typeof x === 'string' ? { svar: x } : x) as J
    return {
      id: uid(),
      // Placeholder positions in a grid; the lecturer moves them onto the image.
      x: 5 + (i % 4) * 24,
      y: 5 + Math.floor(i / 4) * 14,
      w: 20,
      h: 10,
      answer: s(pick(l, 'svar', 'tekst', 'answer')),
      choices: a(pick(l, 'valg', 'choices'))
        .map(s)
        .filter((c) => c && c !== s(pick(l, 'svar', 'tekst', 'answer')))
    }
  })
  const hints = labels
    .map((x, i) => {
      const l = (typeof x === 'string' ? {} : x) as J
      const hint = s(pick(l, 'plassering', 'position'))
      return hint ? `Boks ${i + 1}: ${hint}` : ''
    })
    .filter(Boolean)
  if (hints.length) part.imageDescription = [part.imageDescription, 'Plassering av bokser:', ...hints].filter(Boolean).join('\n')
  part.distractors = a(pick(o, 'feil_merkelapper', 'distraktorer', 'distractors')).map(s).filter(Boolean)
}

export function aiTaskToTask(o: J, warnings: string[], index: number): Task | null {
  const title = s(pick(o, 'tittel', 'title', 'navn')) || `Oppgave ${index + 1}`
  const where = `Oppgave ${index + 1} («${title}»)`
  let rawParts = a(pick(o, 'deler', 'parts', 'deloppgaver'))
  // A model sometimes returns the part fields directly on the task
  if (!rawParts.length && pick(o, 'type')) rawParts = [o]
  const parts = rawParts.map((p) => aiPartToPart(p as J, warnings, where)).filter((p): p is Part => !!p)
  if (!parts.length) {
    warnings.push(`${where}: ingen gyldige deler, hoppet over.`)
    return null
  }
  return { id: uid(), title, topic: s(pick(o, 'tema', 'topic')), parts }
}

export function aiTasksToTasks(json: unknown): { tasks: Task[]; warnings: string[] } {
  const warnings: string[] = []
  const root = (json ?? {}) as J
  const list = Array.isArray(json) ? json : a(pick(root, 'oppgaver', 'tasks', 'items'))
  const tasks = list.map((t, i) => aiTaskToTask(t as J, warnings, i)).filter((t): t is Task => !!t)
  return { tasks, warnings }
}

// ------------------------------------------------------------ model → AI

function clean(html: string): string {
  return htmlToText(html)
}

export function partToAi(p: Part): J | null {
  if (p.type === 'raw') return null
  const o: J = { type: AI_TYPE_NAMES[p.type] }
  if (p.type !== 'passage') {
    // Show the text as the candidate sees it, with "(n rette svar)" when the program adds it
    o.oppgavetekst = clean(p.type === 'mcq' ? mcqStimulus(p as McqPart) : p.stimulus)
    o.poeng = p.points
  }
  switch (p.type) {
    case 'mcq':
      o.alternativer = (p as McqPart).options.map((x) => ({
        tekst: clean(x.text),
        riktig: x.correct,
        ...(x.rationale ? { begrunnelse: x.rationale } : {})
      }))
      break
    case 'essay':
    case 'mathessay':
    case 'chemessay':
      o.maks_ord = p.maxWords
      break
    case 'classification': {
      o.kolonner = p.columns
      if (p.rows.length) o.rader = p.rows
      const cols = Math.max(1, p.columns.length)
      const placed = new Set<string>()
      o.plasseringer = p.cells.flatMap((ids, c) =>
        ids.map((id) => {
          placed.add(id)
          const item = p.items.find((i) => i.id === id)
          return {
            element: item?.text ?? '',
            ...(p.rows.length ? { rad: p.rows[Math.floor(c / cols)] } : {}),
            kolonne: p.columns[c % cols]
          }
        })
      )
      o.feil_elementer = p.items.filter((i) => !placed.has(i.id)).map((i) => i.text)
      break
    }
    case 'cloze':
      if (p.variant === 'dropdown') o.variant = 'rullgardin'
      o.tekst = looksLikeHtml(p.text) ? htmlToText(p.text) : p.text
      break
    case 'imagelabel':
      o.variant = p.variant === 'drag' ? 'dra' : p.variant === 'dropdown' ? 'rullgardin' : 'skriv'
      o.bildebeskrivelse = p.imageDescription || (p.image ? '(bilde finnes)' : '')
      o.merkelapper = p.containers.map((c) => ({ svar: c.answer, ...(p.variant === 'dropdown' ? { valg: c.choices } : {}) }))
      if (p.variant === 'drag') o.feil_merkelapper = p.distractors
      break
    case 'drawing':
      o.bildebeskrivelse = p.imageDescription || (p.image ? '(bakgrunnsbilde finnes)' : '')
      break
    case 'fileupload':
      o.maks_filer = p.maxFiles
      break
    case 'passage':
      o.overskrift = p.heading
      o.innhold = clean(p.stimulus)
      break
  }
  o.fasit = clean(p.answerKey)
  if (p.type !== 'passage') o.poenggivning = describeScoring(p)
  return o
}

export function taskToAi(t: Task): J {
  return {
    tittel: t.title,
    ...(t.topic ? { tema: t.topic } : {}),
    deler: t.parts.map(partToAi).filter(Boolean)
  }
}
