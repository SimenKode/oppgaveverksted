// Turning Copilot's quality-check and approval replies into feedback shown
// per task. Copilot sorts its remarks into academic ones (content,
// correctness, answer key) and structural ones (task type, wrong options,
// wording, points, WISEflow setup); each kind is kept apart.
import type { Approval, Review, ReviewItem, ReviewNotes, Task } from '../model'
import { aiTaskToTask, taskToAi } from './schema'

type J = Record<string, unknown>
const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'object' ? '' : String(v))
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(s).map((x) => x.trim()).filter(Boolean) : s(v).trim() ? [s(v).trim()] : [])
const obj = (v: unknown): J | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : null)

type Severity = ReviewItem['severity']
const RANK: Record<Severity, number> = { ok: 0, mindre: 1, alvorlig: 2 }

function severity(v: unknown): Severity | null {
  const t = s(v).toLowerCase().trim()
  if (!t) return null
  if (t.startsWith('alv') || t.startsWith('maj') || t.startsWith('høy') || t.startsWith('seri')) return 'alvorlig'
  if (t.startsWith('mind') || t.startsWith('min') || t.startsWith('mod')) return 'mindre'
  return 'ok'
}

function approval(v: unknown): Approval | undefined {
  const t = s(v).toLowerCase().trim()
  if (!t) return undefined
  if (t.startsWith('ikke') || t.includes('ikke godkjent') || t.startsWith('avvist') || t.startsWith('not')) return 'ikke_godkjent'
  if (t.includes('merknad') || t.includes('forbehold') || t.includes('with')) return 'merknader'
  if (t.startsWith('godkjent') || t.startsWith('approved') || t === 'ja') return 'godkjent'
  return undefined
}

function notes(v: unknown): { notes: ReviewNotes; severity: Severity | null } {
  const o = obj(v)
  if (!o) return { notes: { issues: list(v), suggestions: [] }, severity: null }
  return { notes: { issues: list(o.problemer ?? o.issues), suggestions: list(o.forslag ?? o.suggestions) }, severity: severity(o.alvorlighet) }
}

const empty = (n?: ReviewNotes): boolean => !n || (!n.issues.length && !n.suggestions.length)

/** A short fingerprint of what the task says, to see whether it changed after approval */
export function taskKey(t: Task): string {
  const str = JSON.stringify(taskToAi(t))
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}

/** The task an item refers to: "nr" is the number in the quiz; fall back to the position in what was sent */
function findTask(nr: number, i: number, tasks: Task[], all: Task[]): Task | undefined {
  const byQuiz = all[nr - 1]
  return byQuiz && tasks.includes(byQuiz) ? byQuiz : (tasks[nr - 1] ?? tasks[i])
}

/**
 * @param tasks the tasks that were sent
 * @param all   the whole quiz, when the tasks were numbered as in the quiz
 */
export function reviewFromJson(json: unknown, tasks: Task[], all: Task[] = tasks): { review: Review; warnings: string[] } {
  const warnings: string[] = []
  const o = (json ?? {}) as J
  const raw = Array.isArray(o.oppgaver) ? (o.oppgaver as J[]) : obj(o.oppgave) ? [o.oppgave as J] : []
  const items: ReviewItem[] = raw.map((r, i) => {
    const nr = Number(r.nr) || i + 1
    const task = findTask(nr, i, tasks, all)
    if (!task) warnings.push(`Tilbakemelding på oppgave nr. ${nr}, som ikke finnes i settet.`)
    let revised: Task | undefined
    // A copy of the template's placeholder (parts as plain strings) is not a revision
    const rev = obj(r.revidert)
    if (rev && Array.isArray(rev.deler) && rev.deler.some((d) => obj(d))) {
      const t = aiTaskToTask(r.revidert as J, warnings, nr - 1)
      if (t) revised = t
    }
    const academic = notes(r.faglig ?? r.faglige ?? r.academic)
    const structural = notes(r.struktur ?? r.oppgavestruktur ?? r.strukturelle ?? r.structural)
    const appr = approval(r.vurdering ?? r.godkjenning ?? r.approval)
    // Overall severity: the worst of what Copilot said
    const levels = [severity(r.alvorlighet), academic.severity, structural.severity].filter((x): x is Severity => !!x)
    if (appr === 'ikke_godkjent') levels.push('alvorlig')
    if (appr === 'merknader') levels.push('mindre')
    const sev = levels.reduce<Severity>((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok')
    const item: ReviewItem = {
      taskId: task?.id ?? '',
      taskNumber: nr,
      title: s(r.tittel) || task?.title || `Oppgave ${nr}`,
      severity: sev,
      issues: list(r.problemer),
      suggestions: list(r.forslag),
      revised
    }
    if (!empty(academic.notes)) item.academic = academic.notes
    if (!empty(structural.notes)) item.structural = structural.notes
    if (appr) {
      item.approval = appr
      if (task) item.approvalKey = taskKey(task)
    }
    return item
  })
  return {
    review: {
      createdAt: new Date().toISOString(),
      summary: s(o.helhetsvurdering ?? o.oppsummering),
      overall: s(o['samlet_nivå'] ?? o.samlet_niva),
      items
    },
    warnings
  }
}

/**
 * Merge new feedback into what the quiz already has. Feedback replaces older
 * feedback on the same task, but an approval stays until a new approval
 * replaces it (a quality check does not withdraw it).
 */
export function mergeReviewItems(old: ReviewItem[], fresh: ReviewItem[]): ReviewItem[] {
  const byTask = new Map(old.map((i) => [i.taskId, i]))
  for (const f of fresh) {
    const prev = byTask.get(f.taskId)
    const keep = prev && !f.approval && prev.approval ? { approval: prev.approval, approvalKey: prev.approvalKey } : {}
    byTask.set(f.taskId, { ...f, ...keep, changes: prev?.changes })
  }
  return [...byTask.values()].sort((a, b) => a.taskNumber - b.taskNumber)
}

export interface RevisedTask {
  taskId: string
  task: Task
  changes: { academic: string[]; structural: string[] }
}

/** Tasks Copilot revised (or made again as another type), matched to the ones sent by number */
export function revisedFromJson(json: unknown, tasks: Task[], all: Task[] = tasks): { revised: RevisedTask[]; warnings: string[] } {
  const warnings: string[] = []
  const o = (json ?? {}) as J
  const raw = Array.isArray(json) ? (json as J[]) : Array.isArray(o.oppgaver) ? (o.oppgaver as J[]) : []
  const revised: RevisedTask[] = []
  const used = new Set<string>()
  raw.forEach((r, i) => {
    const nr = Number(r.nr) || 0
    let task = nr ? findTask(nr, i, tasks, all) : tasks[i]
    if (task && used.has(task.id)) task = tasks.find((t) => !used.has(t.id))
    if (!task) {
      warnings.push(`Copilot sendte en oppgave til (nr. ${nr || i + 1}) som ikke hører til de valgte; den er ikke tatt med.`)
      return
    }
    const t = aiTaskToTask(r, warnings, (nr || i + 1) - 1)
    if (!t) return
    used.add(task.id)
    // Keep what WISEflow had on parts of the same type (stimulus_review, layout and so on)
    t.parts.forEach((np, k) => {
      const old = task!.parts[k]
      if (old && old.type === np.type && old.origin) np.origin = old.origin
    })
    const ch = obj(r.endringer) ?? {}
    revised.push({
      taskId: task.id,
      task: { ...t, id: task.id, topic: t.topic || task.topic },
      changes: { academic: list(ch.faglig ?? ch.faglige), structural: list(ch.struktur ?? ch.oppgavestruktur ?? ch.strukturelle) }
    })
  })
  for (const t of tasks) if (!used.has(t.id)) warnings.push(`Fikk ingen ny versjon av «${t.title}».`)
  return { revised, warnings }
}
