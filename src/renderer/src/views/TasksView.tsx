import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state'
import type { Part, QuestionType, Review, Task } from '@shared/model'
import { CREATABLE_TYPES, newPart, newTask, TYPE_LABELS, taskPoints, uid } from '@shared/model'
import { lintProject, type LintIssue } from '@shared/lint'
import { fmt } from '@shared/scoring'
import { PartEditor, typeLabel, type Patch } from '../editors/PartEditor'
import { CopilotDialog } from '../components/CopilotDialog'
import { GrowText } from '../components/GrowText'
import { TaskPreview } from '../components/TaskPreview'
import { ApprovalTag, approvalState, ReviewNotesView, severityLabel } from '../components/ReviewNotes'
import { buildApprovalPlan, buildRevisePlan, type PromptPlan } from '@shared/ai/prompts'
import { mergeReviewItems, reviewFromJson, revisedFromJson } from '@shared/ai/review'
import { ask } from '../components/Ask'

type Mode = 'les' | 'rediger'
type StatusFilter = 'alle' | 'feil' | 'merknader' | 'ikke-godkjent' | 'godkjent'

const FILTERS: Record<StatusFilter, string> = {
  alle: 'Alle oppgaver',
  feil: 'Med feil eller advarsler',
  merknader: 'Med merknader fra Copilot',
  'ikke-godkjent': 'Ikke faglig godkjent ennå',
  godkjent: 'Faglig godkjent'
}

/** A Copilot job on the chosen tasks */
type Job =
  | { kind: 'approval'; tasks: Task[]; index: number; plan: PromptPlan }
  | { kind: 'revise'; tasks: Task[]; batches: Task[][]; batch: number; wish: string; newType?: QuestionType; plan: PromptPlan }

const emptyReview = (): Review => ({ createdAt: new Date().toISOString(), summary: '', overall: '', items: [] })

export function TasksView() {
  const { project, update, selectedTaskId, select, setView, settings, toast } = useApp()
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState<StatusFilter>('alle')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem('ov.taskMode') === 'rediger' ? 'rediger' : 'les'))
  const [ask, setAsk] = useState<{ kind: 'revise' | 'retype'; ids: string[] } | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const setMode = (m: Mode) => {
    localStorage.setItem('ov.taskMode', m)
    setModeState(m)
  }
  const issues = lintProject(project)
  const task = project.tasks.find((t) => t.id === selectedTaskId) ?? project.tasks[0] ?? null
  const reviewOf = (id: string) => project.review?.items.find((r) => r.taskId === id)

  // Forget checks on tasks that are gone
  useEffect(() => {
    const ids = new Set(project.tasks.map((t) => t.id))
    if ([...checked].some((id) => !ids.has(id))) setChecked(new Set([...checked].filter((id) => ids.has(id))))
  }, [project.tasks, checked])

  const shown = project.tasks.filter((t) => {
    const q = filter.toLowerCase()
    if (q && !t.title.toLowerCase().includes(q) && !t.topic.toLowerCase().includes(q)) return false
    const rev = reviewOf(t.id)
    const appr = approvalState(rev, t)
    switch (status) {
      case 'feil':
        return issues.some((i) => i.taskId === t.id)
      case 'merknader':
        return !!rev && rev.severity !== 'ok'
      case 'ikke-godkjent':
        return !appr || appr.className !== 'godkjent'
      case 'godkjent':
        return appr?.className === 'godkjent'
      default:
        return true
    }
  })
  const chosen = project.tasks.filter((t) => checked.has(t.id))
  const chosenPoints = chosen.reduce((n, t) => n + taskPoints(t), 0)
  const allShownChecked = shown.length > 0 && shown.every((t) => checked.has(t.id))

  function add(type: QuestionType) {
    const t = newTask(type, `Ny oppgave ${project.tasks.length + 1}`)
    update((d) => {
      const i = d.tasks.findIndex((x) => x.id === task?.id)
      d.tasks.splice(i >= 0 ? i + 1 : d.tasks.length, 0, t)
    })
    select(t.id)
    setMode('rediger')
  }

  function toggle(id: string, on: boolean) {
    const s = new Set(checked)
    if (on) s.add(id)
    else s.delete(id)
    setChecked(s)
  }

  // ---------------------------------------------------------------- Copilot jobs
  function startApproval(tasks: Task[]) {
    setJob({ kind: 'approval', tasks, index: 0, plan: buildApprovalPlan(project, settings, tasks[0], 0, tasks.length) })
  }
  function startRevise(tasks: Task[], wish: string, newType?: QuestionType) {
    const size = Math.max(1, settings.reviewBatch)
    const batches: Task[][] = []
    for (let i = 0; i < tasks.length; i += size) batches.push(tasks.slice(i, i + size))
    setJob({ kind: 'revise', tasks, batches, batch: 0, wish, newType, plan: buildRevisePlan(project, settings, batches[0], wish, newType) })
  }

  function onApprovalReply(j: Extract<Job, { kind: 'approval' }>, json: unknown) {
    const t = j.tasks[j.index]
    const { review, warnings } = reviewFromJson(json, [t], project.tasks)
    const item = review.items.find((i) => i.taskId === t.id)
    if (!item) return { ok: false, message: 'Copilot svarte, men uten vurdering av oppgaven. Se svaret i Copilot, og trykk «Prøv igjen».', warnings }
    update((d) => {
      const nr = d.tasks.findIndex((x) => x.id === t.id) + 1
      if (nr > 0) item.taskNumber = nr
      d.review = d.review ?? emptyReview()
      d.review.items = mergeReviewItems(d.review.items, [item])
    })
    const label = item.approval === 'godkjent' ? 'godkjent' : item.approval === 'merknader' ? 'godkjent med merknader' : item.approval ? 'ikke godkjent' : 'vurdert'
    return { ok: true, message: `«${t.title}» er ${label}.`, warnings }
  }

  function onReviseReply(j: Extract<Job, { kind: 'revise' }>, json: unknown) {
    const sent = j.batches[j.batch]
    const { revised, warnings } = revisedFromJson(json, sent, project.tasks)
    if (!revised.length) return { ok: false, message: 'Copilot svarte, men uten nye versjoner av oppgavene. Se svaret i Copilot, og trykk «Prøv igjen».', warnings }
    update((d) => {
      for (const r of revised) {
        const i = d.tasks.findIndex((x) => x.id === r.taskId)
        if (i < 0) continue
        d.tasks[i] = r.task
        d.review = d.review ?? emptyReview()
        const it = d.review.items.find((x) => x.taskId === r.taskId)
        if (it) {
          it.changes = r.changes
          it.revised = undefined
        } else {
          d.review.items.push({ taskId: r.taskId, taskNumber: i + 1, title: r.task.title, severity: 'ok', issues: [], suggestions: [], changes: r.changes })
          d.review.items.sort((a, b) => a.taskNumber - b.taskNumber)
        }
      }
    })
    toast('Oppgavene er byttet ut med Copilots versjoner. Angre (Ctrl+Z) for å gå tilbake.')
    return {
      ok: true,
      message: `${revised.length} oppgave${revised.length === 1 ? '' : 'r'} er oppdatert. Bruk Angre om du vil tilbake.`,
      warnings
    }
  }

  return (
    <div className="tasks-layout">
      <aside className="task-list">
        <input placeholder="Søk i oppgaver" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Vis">
          {Object.entries(FILTERS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="list-summary">
          <label className="inline">
            <input
              type="checkbox"
              checked={allShownChecked}
              onChange={(e) => setChecked(e.target.checked ? new Set([...checked, ...shown.map((t) => t.id)]) : new Set([...checked].filter((id) => !shown.some((t) => t.id === id))))}
            />
            Velg alle viste
          </label>
          <span className="muted small">
            {shown.length === project.tasks.length ? `${project.tasks.length} oppgaver` : `${shown.length} av ${project.tasks.length} vist`} ·{' '}
            {fmt(project.tasks.reduce((n, t) => n + taskPoints(t), 0))} poeng
          </span>
        </div>

        <AddMenu label="Ny oppgave" onPick={add} />
        {project.tasks.length === 0 && (
          <div className="empty">
            Ingen oppgaver ennå.
            <button className="link" onClick={() => setView('bestilling')}>
              Bestill oppgaver fra Copilot
            </button>
            eller åpne en WISEflow-eksport.
          </div>
        )}
        {project.tasks.length > 0 && shown.length === 0 && <div className="empty">Ingen oppgaver passer med søket eller filteret.</div>}
        <ol>
          {shown.map((t) => {
            const n = project.tasks.indexOf(t) + 1
            const ti = issues.filter((i) => i.taskId === t.id)
            const err = ti.some((i) => i.level === 'feil')
            const rev = reviewOf(t.id)
            return (
              <li key={t.id} className={`${t.id === task?.id ? 'active' : ''} ${checked.has(t.id) ? 'checked' : ''}`} onClick={() => select(t.id)}>
                <input
                  type="checkbox"
                  className="pick"
                  checked={checked.has(t.id)}
                  aria-label={`Velg oppgave ${n}`}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => toggle(t.id, e.target.checked)}
                />
                <div
                  className="t-body"
                  role="button"
                  tabIndex={0}
                  aria-current={t.id === task?.id ? 'true' : undefined}
                  onKeyDown={(e) => {
                    // Enter or space opens the task; the arrow keys move through the list
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      select(t.id)
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault()
                      const all = [...(e.currentTarget.closest('ol')?.querySelectorAll<HTMLElement>('.t-body') ?? [])]
                      const i = all.indexOf(e.currentTarget)
                      const next = all[e.key === 'ArrowDown' ? Math.min(all.length - 1, i + 1) : Math.max(0, i - 1)]
                      const id = shown[all.indexOf(next)]?.id
                      if (id) select(id)
                      next?.focus()
                    }
                  }}
                >
                  <div className="t-title">
                    <span className="t-num">{n}.</span> {t.title || '(uten tittel)'}
                  </div>
                  <div className="t-meta">
                    <span>{t.parts.map((p) => TYPE_LABELS[p.type]).join(' + ')}</span>
                    <span className="t-points">{fmt(taskPoints(t))} p</span>
                  </div>
                  <div className="t-status">
                    {err && (
                      <span className="tag bad" title={ti.map((i) => i.message).join('\n')}>
                        Feil som må rettes
                      </span>
                    )}
                    {!err && ti.length > 0 && (
                      <span className="tag warn" title={ti.map((i) => i.message).join('\n')}>
                        Advarsel
                      </span>
                    )}
                    {rev && rev.severity !== 'ok' && <span className={`tag ${rev.severity}`}>Copilot: {severityLabel(rev.severity)}</span>}
                    <ApprovalTag item={rev} task={t} />
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
        {/* Fixed at the bottom of the list, so checking a task never moves the list */}
        {chosen.length > 0 && (
          <div className="selection">
            <div className="selection-head">
              <strong>
                {chosen.length} valgt · {fmt(chosenPoints)} poeng
              </strong>
              <button className="link" onClick={() => setChecked(new Set())}>
                Fjern valget
              </button>
            </div>
            <button className="primary" onClick={() => startApproval(chosen)}>
              Faglig godkjenning i Copilot
            </button>
            <button onClick={() => setAsk({ kind: 'revise', ids: chosen.map((t) => t.id) })}>Revider med Copilot</button>
            <button onClick={() => setAsk({ kind: 'retype', ids: chosen.map((t) => t.id) })}>Lag på nytt som en annen type</button>
          </div>
        )}

      </aside>
      <section className="task-editor">
        {task ? (
          <TaskEditor
            key={task.id}
            task={task}
            issues={issues.filter((i) => i.taskId === task.id)}
            mode={mode}
            setMode={setMode}
            onRevise={() => setAsk({ kind: 'revise', ids: [task.id] })}
            onApprove={() => startApproval([task])}
          />
        ) : (
          <div className="empty big">Velg eller lag en oppgave.</div>
        )}
      </section>

      {ask && (
        <AskDialog
          kind={ask.kind}
          count={ask.ids.length}
          onCancel={() => setAsk(null)}
          onRun={(wish, type) => {
            const tasks = project.tasks.filter((t) => ask.ids.includes(t.id))
            setAsk(null)
            startRevise(tasks, wish, type)
          }}
        />
      )}

      {job?.kind === 'approval' && (
        <CopilotDialog
          title={`Faglig godkjenning${job.tasks.length > 1 ? ` (oppgave ${job.index + 1} av ${job.tasks.length})` : ''}`}
          plan={job.plan}
          expect="kontroll"
          onReply={(json) => onApprovalReply(job, json)}
          next={
            job.index + 1 < job.tasks.length
              ? {
                  label: `Neste oppgave (${job.index + 2} av ${job.tasks.length})`,
                  run: () => setJob({ ...job, index: job.index + 1, plan: buildApprovalPlan(project, settings, job.tasks[job.index + 1], job.index + 1, job.tasks.length) })
                }
              : undefined
          }
          onClose={() => setJob(null)}
        />
      )}
      {job?.kind === 'revise' && (
        <CopilotDialog
          title={`${job.newType ? `Lag på nytt som ${TYPE_LABELS[job.newType].toLowerCase()}` : 'Revider med Copilot'}${job.batches.length > 1 ? ` (gruppe ${job.batch + 1} av ${job.batches.length})` : ''}`}
          plan={job.plan}
          expect="oppgaver"
          onReply={(json) => onReviseReply(job, json)}
          next={
            job.batch + 1 < job.batches.length
              ? {
                  label: `Neste gruppe (${job.batch + 2} av ${job.batches.length})`,
                  run: () => {
                    // Build from the quiz as it is now (the previous group may have changed)
                    const ids = job.batches[job.batch + 1].map((t) => t.id)
                    const now = project.tasks.filter((t) => ids.includes(t.id))
                    setJob({ ...job, batch: job.batch + 1, plan: buildRevisePlan(project, settings, now, job.wish, job.newType) })
                  }
                }
              : undefined
          }
          onClose={() => setJob(null)}
        />
      )}
    </div>
  )
}

function AskDialog({ kind, count, onCancel, onRun }: { kind: 'revise' | 'retype'; count: number; onCancel: () => void; onRun: (wish: string, type?: QuestionType) => void }) {
  const [wish, setWish] = useState('')
  const [type, setType] = useState<QuestionType>('classification')
  const what = count === 1 ? 'oppgaven' : `de ${count} oppgavene`
  return (
    <div className="modal-back">
      <div className="modal">
        <header>
          <h2>{kind === 'revise' ? 'Revider med Copilot' : 'Lag på nytt som en annen type'}</h2>
          <button className="close" onClick={onCancel} aria-label="Lukk">
            ×
          </button>
        </header>
        <div className="modal-body">
          {kind === 'retype' && (
            <label>
              Ny oppgavetype for {what}
              <select value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
                {CREATABLE_TYPES.filter((t) => t !== 'passage').map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {kind === 'revise' ? `Hva vil du ha forbedret i ${what}? (valgfritt)` : 'Andre ønsker (valgfritt)'}
            <textarea
              rows={4}
              autoFocus
              value={wish}
              onChange={(e) => setWish(e.target.value)}
              placeholder={
                kind === 'revise'
                  ? 'For eksempel: bedre gale alternativer, gjør den vanskeligere, skriv en grundigere sensorveiledning'
                  : 'For eksempel: bruk rader for tiltak og kolonner for risiko'
              }
            />
          </label>
          <p className="muted small">
            Copilot sender tilbake nye versjoner, og programmet bytter dem inn. Du kan angre (Ctrl+Z). Copilot skriver også hva den endret, faglig og i oppgavestrukturen.
          </p>
          <div className="row end">
            <button onClick={onCancel}>Avbryt</button>
            <button className="primary" onClick={() => onRun(wish, kind === 'retype' ? type : undefined)}>
              Kjør i Copilot
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function AddMenu({ label, onPick }: { label: string; onPick: (t: QuestionType) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="addmenu">
      <button className="primary" onClick={() => setOpen(!open)}>
        <span className="plus">+</span> {label}
      </button>
      {open && (
        <div className="menu" onMouseLeave={() => setOpen(false)}>
          {CREATABLE_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => {
                setOpen(false)
                onPick(t)
              }}
            >
              {TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function TaskEditor({
  task,
  issues,
  mode,
  setMode,
  onRevise,
  onApprove
}: {
  task: Task
  issues: LintIssue[]
  mode: Mode
  setMode: (m: Mode) => void
  onRevise: () => void
  onApprove: () => void
}) {
  const { project, update, select } = useApp()
  const [showKey, setShowKey] = useState(true)
  const idx = project.tasks.findIndex((t) => t.id === task.id)
  const review = project.review?.items.find((r) => r.taskId === task.id)

  const patchTask = (f: (t: Task) => void) =>
    update((d) => {
      const t = d.tasks.find((x) => x.id === task.id)
      if (t) f(t as Task)
    })
  const patchPart =
    (partId: string): Patch =>
    (recipe) =>
      update((d) => {
        const p = d.tasks.find((x) => x.id === task.id)?.parts.find((x) => x.id === partId)
        if (p) recipe(p)
      })

  const move = (dir: -1 | 1) =>
    update((d) => {
      const j = idx + dir
      if (j < 0 || j >= d.tasks.length) return
      ;[d.tasks[idx], d.tasks[j]] = [d.tasks[j], d.tasks[idx]]
    })

  const movePart = (i: number, dir: -1 | 1) =>
    patchTask((t) => {
      const j = i + dir
      if (j < 0 || j >= t.parts.length) return
      ;[t.parts[i], t.parts[j]] = [t.parts[j], t.parts[i]]
    })

  const general = useMemo(() => issues.filter((i) => !i.partId), [issues])
  const hasNotes = !!review && (review.severity !== 'ok' || !!review.academic || !!review.structural || review.issues.length > 0 || !!review.changes)

  const modeSwitch = (
    <div className="segmented" role="group" aria-label="Visning">
      <button className={mode === 'les' ? 'on' : ''} onClick={() => setMode('les')}>
        Les
      </button>
      <button className={mode === 'rediger' ? 'on' : ''} onClick={() => setMode('rediger')}>
        Rediger
      </button>
    </div>
  )

  if (mode === 'les') {
    return (
      <div className="page narrow">
        <div className="row toolbar">
          {modeSwitch}
          <label className="inline">
            <input type="checkbox" checked={showKey} onChange={(e) => setShowKey(e.target.checked)} /> Vis fasit og poeng
          </label>
          <span className="grow" />
          <button onClick={onApprove}>Faglig godkjenning</button>
          <button onClick={onRevise}>Revider med Copilot</button>
        </div>
        {(review?.approval || hasNotes) && (
          <div className="review-box">
            <div className="row">
              <strong>Copilot</strong>
              {review && review.severity !== 'ok' && <span className={`tag ${review.severity}`}>{severityLabel(review.severity)}</span>}
              <ApprovalTag item={review} task={task} />
            </div>
            {review && <ReviewNotesView item={review} />}
          </div>
        )}
        {issues.length > 0 && <Issues issues={issues} />}
        <TaskPreview task={task} number={idx + 1} showKey={showKey} />
      </div>
    )
  }

  return (
    <div className="page narrow">
      <div className="row toolbar">{modeSwitch}</div>
      <div className="task-head">
        <GrowText className="task-title" value={task.title} placeholder="Tittel (f.eks. «Tema - Underemne 4»)" onChange={(v) => patchTask((t) => void (t.title = v))} />
        <label className="topic-field">
          Tema
          <GrowText className="topic" value={task.topic} placeholder="Tema i emnet" onChange={(v) => patchTask((t) => void (t.topic = v))} />
        </label>
      </div>
      <div className="row toolbar">
        <span className="muted">
          Oppgave {idx + 1} av {project.tasks.length} · {fmt(taskPoints(task))} poeng
        </span>
        <span className="grow" />
        <button onClick={() => move(-1)} disabled={idx === 0}>
          Flytt opp
        </button>
        <button onClick={() => move(1)} disabled={idx === project.tasks.length - 1}>
          Flytt ned
        </button>
        <button
          onClick={() => {
            const copy: Task = JSON.parse(JSON.stringify(task))
            copy.id = uid()
            copy.title = `${task.title} (kopi)`
            copy.parts.forEach((p) => (p.id = uid()))
            update((d) => void d.tasks.splice(idx + 1, 0, copy))
            select(copy.id)
          }}
        >
          Lag kopi
        </button>
        <button onClick={onRevise}>Revider med Copilot</button>
        <button
          className="danger"
          onClick={async () => {
            const ok = await ask({
              title: 'Slette oppgaven?',
              message: `«${task.title || 'Oppgaven'}» blir slettet. Du kan angre med Angre-knappen øverst.`,
              buttons: [
                { value: 'yes', label: 'Slett', danger: true },
                { value: 'no', label: 'Avbryt', primary: true }
              ],
              cancel: 'no'
            })
            if (ok !== 'yes') return
            update((d) => void (d.tasks = d.tasks.filter((t) => t.id !== task.id)))
            select(project.tasks[idx + 1]?.id ?? project.tasks[idx - 1]?.id ?? null)
          }}
        >
          Slett
        </button>
      </div>

      {review && hasNotes && (
        <details className="review-box" open={review.severity === 'alvorlig'}>
          <summary>
            <strong>Merknader fra Copilot</strong> <span className={`tag ${review.severity}`}>{severityLabel(review.severity)}</span> <ApprovalTag item={review} task={task} />
          </summary>
          <ReviewNotesView item={review} />
        </details>
      )}
      {general.length > 0 && <Issues issues={general} />}

      {task.parts.map((p: Part, i) => (
        <div key={p.id} className="part card">
          <div className="part-head row">
            <strong>
              {task.parts.length > 1 ? `${String.fromCharCode(97 + i)}) ` : ''}
              {typeLabel(p)}
            </strong>
            <span className="grow" />
            {task.parts.length > 1 && (
              <>
                <button className="icon" onClick={() => movePart(i, -1)} disabled={i === 0} title="Flytt opp">
                  <ArrowUp size={15} aria-hidden="true" />
                </button>
                <button className="icon" onClick={() => movePart(i, 1)} disabled={i === task.parts.length - 1} title="Flytt ned">
                  <ArrowDown size={15} aria-hidden="true" />
                </button>
              </>
            )}
            <select
              value=""
              onChange={(e) => {
                const t = e.target.value as QuestionType
                if (!t) return
                patchTask((tt) => {
                  const old = tt.parts[i]
                  const np = newPart(t, old.points)
                  np.stimulus = old.stimulus
                  np.answerKey = old.answerKey
                  np.id = old.id
                  tt.parts[i] = np
                })
              }}
              title="Bytt oppgavetype (oppgaveteksten og fasiten beholdes)"
            >
              <option value="">Bytt type</option>
              {CREATABLE_TYPES.filter((t) => t !== p.type).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            {task.parts.length > 1 && (
              <button className="icon danger" title="Fjern delen" onClick={() => patchTask((t) => void t.parts.splice(i, 1))}>
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          <Issues issues={issues.filter((x) => x.partId === p.id)} />
          <PartEditor part={p} patch={patchPart(p.id)} />
        </div>
      ))}
      <AddMenu label="Legg til del i oppgaven" onPick={(t) => patchTask((tt) => void (t === 'passage' ? tt.parts.unshift(newPart(t)) : tt.parts.push(newPart(t))))} />
      <p className="muted small">
        Én oppgave er én seksjon i WISEflow. Bruk flere deler for sammensatte oppgaver, f.eks. en passasje øverst og deloppgaver a, b, c under.
      </p>
    </div>
  )
}

function Issues({ issues }: { issues: LintIssue[] }) {
  if (!issues.length) return null
  return (
    <ul className="issues">
      {issues.map((i, k) => (
        <li key={k} className={i.level}>
          {i.level === 'feil' ? 'Feil: ' : 'Merk: '}
          {i.message}
        </li>
      ))}
    </ul>
  )
}
