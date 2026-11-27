import { useMemo, useState } from 'react'
import { useApp } from '../state'
import type { Task } from '@shared/model'
import { buildReviewPlan, type PromptPlan } from '@shared/ai/prompts'
import { reviewFromJson } from '@shared/ai/review'
import { lintProject } from '@shared/lint'
import { CopilotDialog } from '../components/CopilotDialog'

export function ReviewView() {
  const { project, update, settings, select, setView, toast } = useApp()
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  const [plan, setPlan] = useState<{ plan: PromptPlan; tasks: Task[]; batch: number; batches: Task[][] } | null>(null)
  const issues = lintProject(project)
  const selected = chosen ?? new Set(project.tasks.map((t) => t.id))
  const tasks = project.tasks.filter((t) => selected.has(t.id))
  const groups = Math.max(1, Math.ceil(tasks.length / Math.max(1, settings.reviewBatch)))
  const preview = useMemo(() => buildReviewPlan(project, settings, tasks.slice(0, settings.reviewBatch)), [project, settings, tasks])
  const r = project.review

  // Copilot fails on very long answers, so the check runs in groups
  function startBatch(batches: Task[][], batch: number) {
    setPlan({ plan: buildReviewPlan(project, settings, batches[batch]), tasks: batches[batch], batch, batches })
  }
  function start() {
    const size = Math.max(1, settings.reviewBatch)
    const batches: Task[][] = []
    for (let i = 0; i < tasks.length; i += size) batches.push(tasks.slice(i, i + size))
    startBatch(batches, 0)
  }

  function applyRevision(taskId: string) {
    const item = r?.items.find((i) => i.taskId === taskId)
    if (!item?.revised) return
    update((d) => {
      const i = d.tasks.findIndex((t) => t.id === taskId)
      if (i >= 0) d.tasks[i] = { ...item.revised!, id: taskId, topic: item.revised!.topic || d.tasks[i].topic }
      const ri = d.review?.items.find((x) => x.taskId === taskId)
      if (ri) {
        ri.revised = undefined
        ri.suggestions = [...ri.suggestions, '(Copilots forslag er tatt i bruk.)']
      }
    })
    toast('Copilots versjon er tatt i bruk. Angre (Ctrl+Z) for å gå tilbake.')
  }

  return (
    <div className="page">
      <h1>Kvalitetskontroll</h1>
      <p className="lead">
        Copilot leser gjennom oppgavene som en kritisk fagfelle: faglig korrekthet, entydighet, gale alternativer, nivå, språk, poeng og fasit. Den foreslår også forbedrede
        versjoner.
      </p>

      <section className="card">
        <h2>Programmets egne sjekker</h2>
        {issues.length === 0 ? (
          <p className="ok">Ingen mekaniske feil funnet.</p>
        ) : (
          <ul className="issues">
            {issues.slice(0, 40).map((i, k) => {
              const t = project.tasks.find((x) => x.id === i.taskId)
              return (
                <li key={k} className={i.level}>
                  <button
                    className="link"
                    onClick={() => {
                      select(i.taskId)
                      setView('oppgaver')
                    }}
                  >
                    {project.tasks.indexOf(t!) + 1}. {t?.title}
                  </button>
                  : {i.message}
                </li>
              )
            })}
            {issues.length > 40 && <li>… og {issues.length - 40} til.</li>}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Kontroller med Copilot</h2>
        <div className="row">
          <button onClick={() => setChosen(null)}>Velg alle</button>
          <button onClick={() => setChosen(new Set())}>Velg ingen</button>
          <span className="muted">
            {tasks.length} av {project.tasks.length} valgt{groups > 1 ? ` · kontrolleres i ${groups} grupper à ${settings.reviewBatch}` : ''} · første melding blir{' '}
            {preview.messages.reduce((n, m) => n + m.text.length, 0).toLocaleString('nb-NO')} tegn
          </span>
        </div>
        <ul className="choose">
          {project.tasks.map((t, i) => (
            <li key={t.id}>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={selected.has(t.id)}
                  onChange={(e) => {
                    const s = new Set(selected)
                    if (e.target.checked) s.add(t.id)
                    else s.delete(t.id)
                    setChosen(s)
                  }}
                />
                {i + 1}. {t.title}
              </label>
            </li>
          ))}
        </ul>
        {preview.notes.map((n, i) => (
          <div key={i} className="warnings">
            {n}
          </div>
        ))}
        <div className="row end">
          <button className="primary big" disabled={!tasks.length} onClick={start}>
            Kontroller kvaliteten
          </button>
        </div>
      </section>

      {r && (
        <section className="card">
          <h2>
            Tilbakemelding fra Copilot <span className="muted small">{new Date(r.createdAt).toLocaleString('nb-NO')}</span>
          </h2>
          {r.overall && (
            <p>
              <strong>Samlet nivå:</strong> {r.overall}
            </p>
          )}
          {r.summary && <p className="summary">{r.summary}</p>}
          <div className="review-items">
            {r.items.map((it, k) => (
              <div key={k} className={`review-item ${it.severity}`}>
                <div className="row">
                  <span className={`tag ${it.severity}`}>{it.severity}</span>
                  <strong className="grow">
                    {it.taskNumber}. {it.title}
                  </strong>
                  {it.taskId && (
                    <button
                      onClick={() => {
                        select(it.taskId)
                        setView('oppgaver')
                      }}
                    >
                      Gå til oppgaven
                    </button>
                  )}
                  {it.revised && it.taskId && (
                    <button className="primary" onClick={() => applyRevision(it.taskId)}>
                      Bruk Copilots versjon
                    </button>
                  )}
                </div>
                {it.issues.length > 0 && (
                  <ul>
                    {it.issues.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                )}
                {it.suggestions.length > 0 && (
                  <ul className="suggestions">
                    {it.suggestions.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div className="row end">
            <button className="danger" onClick={() => update((d) => void (d.review = null))}>
              Fjern tilbakemeldingen
            </button>
          </div>
        </section>
      )}

      {plan && (
        <CopilotDialog
          title={`Kvalitetskontroll med Copilot${plan.batches.length > 1 ? ` (gruppe ${plan.batch + 1} av ${plan.batches.length})` : ''}`}
          plan={plan.plan}
          expect="kontroll"
          onReply={(json) => {
            const { review, warnings } = reviewFromJson(json, plan.tasks, project.tasks)
            if (!review.items.length && !review.summary) return { ok: false, message: 'Fant ingen tilbakemelding i svaret.', warnings }
            // Number the feedback as the tasks are numbered in the quiz
            for (const it of review.items) {
              const i = project.tasks.findIndex((t) => t.id === it.taskId)
              if (i >= 0) it.taskNumber = i + 1
            }
            update((d) => {
              if (plan.batch === 0 || !d.review) d.review = review
              else {
                const ids = new Set(review.items.map((i) => i.taskId))
                d.review.items = [...d.review.items.filter((i) => !ids.has(i.taskId)), ...review.items]
                d.review.items.sort((a, b) => a.taskNumber - b.taskNumber)
                if (review.summary) d.review.summary = `${d.review.summary}\n\nGruppe ${plan.batch + 1}: ${review.summary}`.trim()
                d.review.createdAt = review.createdAt
              }
            })
            const bad = review.items.filter((i) => i.severity !== 'ok').length
            return {
              ok: true,
              message: `Tilbakemelding på ${review.items.length} oppgaver hentet. ${bad} har merknader.`,
              warnings
            }
          }}
          next={
            plan.batch + 1 < plan.batches.length
              ? { label: `Neste gruppe (${plan.batch + 2} av ${plan.batches.length})`, run: () => startBatch(plan.batches, plan.batch + 1) }
              : undefined
          }
          onClose={() => setPlan(null)}
        />
      )}
    </div>
  )
}
