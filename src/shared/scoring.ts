// Scoring rules from the owner's WISEflow author manual (chapter 4):
// - Candidates must not gain points by ticking everything or guessing.
// - Minimum score per task is 0 (negative totals are switched off in the
//   question set; every question here also sets allow_negative_scores false).
// - Multiple choice, one correct answer: exact match, no penalty.
// - Multiple choice, several correct: partial match, penalty equal to the
//   task's max score, no rounding.
// - Classification and image label: partial match, no rounding, no penalty
//   (a random guess cannot pay off there in the same way).
// - Essays are marked by hand; give them more points than closed tasks.
import type { Part } from './model'
import { correctCount } from './model'

export interface Scoring {
  scoringType: 'exactMatch' | 'partialMatchV2'
  penalty: number
  rounding: 'none'
}

export function scoringFor(p: Part): Scoring | null {
  switch (p.type) {
    case 'mcq': {
      const n = correctCount(p)
      if (n <= 1) return { scoringType: 'exactMatch', penalty: p.penalty ?? 0, rounding: 'none' }
      return { scoringType: 'partialMatchV2', penalty: p.penalty ?? p.points, rounding: 'none' }
    }
    case 'classification':
    case 'imagelabel':
    case 'cloze':
      return { scoringType: 'partialMatchV2', penalty: p.penalty ?? 0, rounding: 'none' }
    default:
      return null
  }
}

/** One line the lecturer can read, e.g. in the editor and the Word export */
export function describeScoring(p: Part): string {
  const s = scoringFor(p)
  if (p.type === 'passage') return 'Ingen poeng (informasjonstekst).'
  if (!s) return `Rettes manuelt. Maks ${fmt(p.points)} poeng.`
  const kind = s.scoringType === 'exactMatch' ? 'Nøyaktig treff' : 'Delvis treff'
  const pen = s.penalty > 0 ? `minuspoeng ${fmt(s.penalty)}` : 'ingen minuspoeng'
  return `${kind}, ${pen}, ingen avrunding. Maks ${fmt(p.points)} poeng, minst 0.`
}

export function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ',')
}
