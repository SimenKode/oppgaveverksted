// Reading and writing project files (.oppgaver.json), and recognising a
// WISEflow export when the lecturer opens one.
import type { Part, Project, Source, Task } from './model'
import { emptyOrder, emptyProject, uid } from './model'
import { wiseflowToTasks, type ImportResult } from './formats/wiseflow'

export function serializeProject(p: Project): string {
  // Source status "reading" must not survive a restart
  const clean: Project = {
    ...p,
    sources: p.sources.map((s) => (s.status === 'reading' ? { ...s, status: s.text ? 'ready' : 'new' } : s))
  }
  return JSON.stringify(clean, null, 1)
}

export type Loaded = { kind: 'project'; project: Project } | { kind: 'wiseflow'; result: ImportResult }

export function loadText(text: string): Loaded {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('Fila er ikke gyldig JSON.')
  }
  const o = json as Record<string, unknown>
  if (o && o.format === 'oppgaveverksted') return { kind: 'project', project: normalizeProject(o) }
  if (o && (Array.isArray(o.data) || Array.isArray(json))) return { kind: 'wiseflow', result: wiseflowToTasks(json) }
  throw new Error('Kjenner ikke igjen fila. Åpne en prøve lagret i Oppgaveverksted eller en JSON-eksport fra WISEflow.')
}

export function normalizeProject(raw: Record<string, unknown>): Project {
  const base = emptyProject()
  const rawOrder = (raw.order as Partial<Project['order']> | undefined) ?? {}
  const order = { ...emptyOrder(), ...rawOrder, free: { ...emptyOrder().free, ...(rawOrder.free ?? {}) } }
  const tasks = (Array.isArray(raw.tasks) ? (raw.tasks as Task[]) : []).map((t) => ({
    ...t,
    parts: t.parts.map((p): Part => (p.type === 'cloze' && !p.variant ? ({ ...(p as object), variant: 'text' } as Part) : p))
  }))
  const sources = (Array.isArray(raw.sources) ? (raw.sources as Source[]) : []).map((s) => ({
    ...s,
    id: s.id || uid(),
    include: s.include !== false,
    mode: s.mode === 'attach' ? 'attach' : 'text',
    status: s.status === 'reading' ? (s.text ? 'ready' : 'new') : s.status || 'new',
    text: s.text ?? ''
  })) as Source[]
  return {
    ...base,
    title: String(raw.title ?? base.title),
    courseCode: String(raw.courseCode ?? ''),
    semester: String(raw.semester ?? ''),
    tasks,
    sources,
    order,
    review: (raw.review as Project['review']) ?? null
  }
}

/** Give tasks and parts new ids so imported copies never clash with existing ones */
export function withFreshIds(tasks: Task[]): Task[] {
  return tasks.map((t) => ({ ...t, id: uid(), parts: t.parts.map((p) => ({ ...p, id: uid() })) }))
}
