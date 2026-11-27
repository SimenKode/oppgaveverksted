import { useMemo, useState } from 'react'
import { useApp } from '../state'
import type { Part, QuestionType, Task } from '@shared/model'
import { CREATABLE_TYPES, newPart, newTask, TYPE_LABELS, taskPoints, uid } from '@shared/model'
import { lintProject, type LintIssue } from '@shared/lint'
import { fmt } from '@shared/scoring'
import { PartEditor, typeLabel, type Patch } from '../editors/PartEditor'
import { CopilotDialog } from '../components/CopilotDialog'
import { GrowText } from '../components/GrowText'
import { buildImprovePlan } from '@shared/ai/prompts'
import { aiTasksToTasks } from '@shared/ai/schema'
import type { PromptPlan } from '@shared/ai/prompts'

export function TasksView() {
  const { project, update, selectedTaskId, select, setView } = useApp()
  const [filter, setFilter] = useState('')
  const issues = lintProject(project)
  const task = project.tasks.find((t) => t.id === selectedTaskId) ?? project.tasks[0] ?? null
  const shown = project.tasks.filter((t) => !filter || t.title.toLowerCase().includes(filter.toLowerCase()) || t.topic.toLowerCase().includes(filter.toLowerCase()))

  function add(type: QuestionType) {
    const t = newTask(type, `Ny oppgave ${project.tasks.length + 1}`)
    update((d) => {
      const i = d.tasks.findIndex((x) => x.id === task?.id)
      d.tasks.splice(i >= 0 ? i + 1 : d.tasks.length, 0, t)
    })
    select(t.id)
  }

  return (
    <div className="tasks-layout">
      <aside className="task-list">
        <div className="row">
          <input className="grow" placeholder="Søk i oppgaver" value={filter} onChange={(e) => setFilter(e.target.value)} />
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
        <ol>
          {shown.map((t) => {
            const n = project.tasks.indexOf(t) + 1
            const ti = issues.filter((i) => i.taskId === t.id)
            const err = ti.some((i) => i.level === 'feil')
            const rev = project.review?.items.find((r) => r.taskId === t.id)
            return (
              <li key={t.id} className={t.id === task?.id ? 'active' : ''} onClick={() => select(t.id)}>
                <div className="t-title">
                  <span className="t-num">{n}.</span> {t.title || '(uten tittel)'}
                </div>
                <div className="t-meta">
                  {t.parts.map((p) => TYPE_LABELS[p.type]).join(' + ')} · {fmt(taskPoints(t))} p
                  {err && <span className="dot bad" title="Har feil som må rettes" />}
                  {!err && ti.length > 0 && <span className="dot warn" title="Har advarsler" />}
                  {rev && rev.severity !== 'ok' && <span className={`tag ${rev.severity}`}>Copilot: {rev.severity}</span>}
                </div>
              </li>
            )
          })}
        </ol>
      </aside>
      <section className="task-editor">
        {task ? <TaskEditor key={task.id} task={task} issues={issues.filter((i) => i.taskId === task.id)} /> : <div className="empty big">Velg eller lag en oppgave.</div>}
      </section>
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

function TaskEditor({ task, issues }: { task: Task; issues: LintIssue[] }) {
  const { project, update, select, settings, toast } = useApp()
  const [improve, setImprove] = useState<string | null>(null)
  const [plan, setPlan] = useState<PromptPlan | null>(null)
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

  return (
    <div className="page narrow">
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
        <button onClick={() => setImprove('')}>Forbedre med Copilot</button>
        <button
          className="danger"
          onClick={() => {
            if (!confirm(`Slette «${task.title || 'oppgaven'}»? (Du kan angre.)`)) return
            update((d) => void (d.tasks = d.tasks.filter((t) => t.id !== task.id)))
            select(project.tasks[idx + 1]?.id ?? project.tasks[idx - 1]?.id ?? null)
          }}
        >
          Slett
        </button>
      </div>

      {review && (review.issues.length > 0 || review.suggestions.length > 0) && (
        <div className={`review-note ${review.severity}`}>
          <strong>Kvalitetskontroll ({review.severity}):</strong>
          <ul>
            {review.issues.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
            {review.suggestions.map((x, i) => (
              <li key={'s' + i} className="suggestion">
                Forslag: {x}
              </li>
            ))}
          </ul>
        </div>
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
                  ↑
                </button>
                <button className="icon" onClick={() => movePart(i, 1)} disabled={i === task.parts.length - 1} title="Flytt ned">
                  ↓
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
                ×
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

      {improve !== null && !plan && (
        <div className="modal-back">
          <div className="modal">
            <header>
              <h2>Forbedre med Copilot</h2>
              <button className="close" onClick={() => setImprove(null)}>
                ×
              </button>
            </header>
            <div className="modal-body">
              <label>
                Hva vil du ha forbedret? (valgfritt)
                <textarea
                  rows={4}
                  autoFocus
                  value={improve}
                  onChange={(e) => setImprove(e.target.value)}
                  placeholder="F.eks. bedre gale alternativer, gjør den vanskeligere, gjør om til klassifisering, skriv en grundigere sensorveiledning …"
                />
              </label>
              <div className="row end">
                <button onClick={() => setImprove(null)}>Avbryt</button>
                <button className="primary" onClick={() => setPlan(buildImprovePlan(project, settings, task, improve))}>
                  Kjør i Copilot
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {plan && (
        <CopilotDialog
          title="Forbedre med Copilot"
          plan={plan}
          expect="oppgaver"
          onReply={(json) => {
            const { tasks, warnings } = aiTasksToTasks(json)
            const t = tasks[0]
            if (!t) return { ok: false, message: 'Fant ingen oppgave i svaret.', warnings }
            update((d) => {
              const i = d.tasks.findIndex((x) => x.id === task.id)
              if (i >= 0) d.tasks[i] = { ...t, id: task.id, topic: t.topic || task.topic }
            })
            toast('Oppgaven er byttet ut med Copilots forbedrede versjon. Angre (Ctrl+Z) for å gå tilbake.')
            return { ok: true, message: 'Oppgaven er oppdatert. Bruk Angre om du vil tilbake til den gamle.', warnings }
          }}
          onClose={() => {
            setPlan(null)
            setImprove(null)
          }}
        />
      )}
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
