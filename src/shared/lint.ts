// Local checks that run instantly, without Copilot. They catch the
// mechanical mistakes (no correct answer, unplaced items, missing image)
// and the rules from the author manual (n+5 options, essay weighting).

import type { Order, Part, Project, Task } from './model'
import { AUTO_SCORED, clozeSlots, correctCount, labelPool, TYPE_LABELS } from './model'
import { htmlToText } from './html'

export interface LintIssue {
  taskId: string
  partId?: string
  level: 'feil' | 'advarsel'
  message: string
}

function lintPart(t: Task, p: Part, order: Order, out: LintIssue[]): void {
  const add = (level: LintIssue['level'], message: string) => out.push({ taskId: t.id, partId: p.id, level, message })
  const label = TYPE_LABELS[p.type]
  if (p.type !== 'raw' && !htmlToText(p.stimulus).trim()) add('feil', `${label}: oppgaveteksten er tom.`)
  if (p.type !== 'passage' && p.type !== 'raw' && !(p.points > 0)) add('feil', `${label}: maks poeng må være større enn 0.`)
  if (p.type !== 'passage' && p.type !== 'raw' && !htmlToText(p.answerKey).trim())
    add('advarsel', `${label}: mangler fasit/sensorveiledning.`)

  switch (p.type) {
    case 'mcq': {
      const n = correctCount(p)
      const empty = p.options.filter((o) => !htmlToText(o.text).trim()).length
      if (n === 0) add('feil', 'Flervalg: ingen alternativer er merket som riktige.')
      if (empty) add('feil', `Flervalg: ${empty} alternativ${empty === 1 ? '' : 'er'} uten tekst.`)
      const want = n + order.wrongOptionsExtra
      if (n > 0 && p.options.length < want)
        add('advarsel', `Flervalg: ${p.options.length} alternativer. Anbefalt er n + ${order.wrongOptionsExtra} = ${want} for ${n} riktige.`)
      const texts = p.options.map((o) => htmlToText(o.text).trim().toLowerCase()).filter(Boolean)
      if (new Set(texts).size !== texts.length) add('feil', 'Flervalg: to alternativer har samme tekst.')
      if (n > 0 && n < p.options.length && p.options.length >= 3) {
        const lens = p.options.map((o) => htmlToText(o.text).length)
        const longest = Math.max(...lens)
        const correctLongest = p.options.every((o, i) => (lens[i] === longest ? o.correct : true))
        const avgWrong =
          p.options.filter((o) => !o.correct).reduce((s, o) => s + htmlToText(o.text).length, 0) /
          Math.max(1, p.options.length - n)
        const avgRight = p.options.filter((o) => o.correct).reduce((s, o) => s + htmlToText(o.text).length, 0) / n
        if (correctLongest && avgRight > avgWrong * 1.5)
          add('advarsel', 'Flervalg: de riktige alternativene er tydelig lengre enn de gale. Det kan avsløre svaret.')
      }
      if (/alle (de )?(ovennevnte|over)|ingen av (de )?(ovennevnte|over)/i.test(p.options.map((o) => o.text).join(' ')))
        add('advarsel', 'Flervalg: unngå «alle/ingen av de ovennevnte».')
      if (p.announceCorrectCount && /\(\d+ rette? svar\)/i.test(p.stimulus))
        add('advarsel', 'Flervalg: oppgaveteksten nevner allerede antall riktige, og programmet legger det til en gang til.')
      break
    }
    case 'classification': {
      if (!p.columns.filter((c) => c.trim()).length) add('feil', 'Klassifisering: mangler kolonner.')
      if (p.items.length < 2) add('feil', 'Klassifisering: legg til minst to elementer.')
      const placed = new Set(p.cells.flat())
      if (!placed.size) add('feil', 'Klassifisering: ingen elementer er plassert i fasiten.')
      const empty = p.items.filter((i) => !i.text.trim()).length
      if (empty) add('feil', `Klassifisering: ${empty} element${empty === 1 ? '' : 'er'} uten tekst.`)
      break
    }
    case 'cloze': {
      const slots = clozeSlots(p.text)
      if (!slots.length) add('feil', 'Fyll inn tekst: teksten har ingen felt. Skriv svaret i doble hakeparenteser, f.eks. [[vann]].')
      if (slots.some((b) => !b.answer)) add('feil', 'Fyll inn tekst: et felt har ikke noe svar.')
      if (p.variant === 'dropdown' && slots.some((b) => b.choices.length < 2))
        add('advarsel', 'Fyll inn tekst: hver rullgardin bør ha minst to gale valg, f.eks. [[riktig|galt|galt]].')
      break
    }
    case 'imagelabel': {
      if (!p.image) add('feil', 'Merkelappbilde: mangler bilde.')
      if (!p.containers.length) add('feil', 'Merkelappbilde: mangler svarbokser.')
      if (p.containers.some((c) => !c.answer.trim())) add('feil', 'Merkelappbilde: en boks mangler riktig svar.')
      if (p.variant === 'dropdown' && p.containers.some((c) => c.choices.filter((x) => x.trim()).length < 1))
        add('feil', 'Merkelappbilde: hver rullgardin trenger minst ett galt valg.')
      if (p.variant === 'drag' && labelPool(p).length < p.containers.length)
        add('advarsel', 'Merkelappbilde: flere bokser har samme svar.')
      if (p.image && p.image.width > 800) add('advarsel', 'Merkelappbilde: bildet er bredere enn 800 px, og blir kuttet på bærbare skjermer i WISEflow.')
      break
    }
    case 'drawing': {
      if (p.image && p.image.width > 800) add('advarsel', 'Tegning: bildet er bredere enn 800 px.')
      break
    }
    case 'raw':
      add('advarsel', `Delen er av typen «${p.learnosityType}», som ikke kan redigeres her. Den eksporteres uendret til WISEflow og hoppes over i Canvas.`)
      break
  }
}

export function lintTask(t: Task, order: Order): LintIssue[] {
  const out: LintIssue[] = []
  if (!t.title.trim()) out.push({ taskId: t.id, level: 'advarsel', message: 'Oppgaven har ingen tittel.' })
  if (!t.parts.length) out.push({ taskId: t.id, level: 'feil', message: 'Oppgaven har ingen deler.' })
  for (const p of t.parts) lintPart(t, p, order, out)
  return out
}

export function lintProject(project: Project): LintIssue[] {
  const out = project.tasks.flatMap((t) => lintTask(t, project.order))
  // Manual: essays should weigh more than closed tasks.
  const auto = project.tasks.flatMap((t) => t.parts.filter((p) => AUTO_SCORED.includes(p.type)))
  const essays = project.tasks.flatMap((t) =>
    t.parts.filter((p) => p.type === 'essay' || p.type === 'mathessay' || p.type === 'chemessay')
  )
  if (auto.length && essays.length) {
    const maxAuto = Math.max(...auto.map((p) => p.points))
    for (const t of project.tasks)
      for (const p of t.parts)
        if ((p.type === 'essay' || p.type === 'mathessay' || p.type === 'chemessay') && p.points < maxAuto)
          out.push({
            taskId: t.id,
            partId: p.id,
            level: 'advarsel',
            message: `${TYPE_LABELS[p.type]}: gir færre poeng (${p.points}) enn de lukkede oppgavene (opptil ${maxAuto}). Forfattermanualen anbefaler høyere poeng for skriveoppgaver.`
          })
  }
  return out
}
