// Turning Copilot's quality-check reply into feedback shown per task.
import type { Review, ReviewItem, Task } from '../model'
import { aiTaskToTask } from './schema'

type J = Record<string, unknown>
const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(s).filter(Boolean) : s(v) ? [s(v)] : [])

function severity(v: unknown): ReviewItem['severity'] {
  const t = s(v).toLowerCase()
  if (t.startsWith('alv') || t.startsWith('maj') || t.startsWith('høy')) return 'alvorlig'
  if (t.startsWith('mind') || t.startsWith('min') || t.startsWith('mod')) return 'mindre'
  return 'ok'
}

/**
 * @param tasks the tasks that were sent, in the same order as their "nr"
 */
export function reviewFromJson(json: unknown, tasks: Task[]): { review: Review; warnings: string[] } {
  const warnings: string[] = []
  const o = (json ?? {}) as J
  const raw = Array.isArray(o.oppgaver) ? (o.oppgaver as J[]) : []
  const items: ReviewItem[] = raw.map((r, i) => {
    const nr = Number(r.nr) || i + 1
    const task = tasks[nr - 1]
    if (!task) warnings.push(`Tilbakemelding på oppgave nr. ${nr}, som ikke finnes i settet.`)
    let revised: Task | undefined
    if (r.revidert && typeof r.revidert === 'object') {
      const t = aiTaskToTask(r.revidert as J, warnings, nr - 1)
      if (t) revised = t
    }
    return {
      taskId: task?.id ?? '',
      taskNumber: nr,
      title: s(r.tittel) || task?.title || `Oppgave ${nr}`,
      severity: severity(r.alvorlighet),
      issues: list(r.problemer),
      suggestions: list(r.forslag),
      revised
    }
  })
  return {
    review: {
      createdAt: new Date().toISOString(),
      summary: s(o.helhetsvurdering),
      overall: s(o['samlet_nivå'] ?? o.samlet_niva),
      items
    },
    warnings
  }
}
