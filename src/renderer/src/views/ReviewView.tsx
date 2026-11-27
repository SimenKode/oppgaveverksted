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
  const [plan, setPlan] = useState<{ plan: PromptPlan; tasks: Task[] } | null>(null)
  const issues = lintProject(project)
  const selected = chosen ?? new Set(project.tasks.map((t) => t.id))
  const tasks = project.tasks.filter((t) => selected.has(t.id))
  const preview = useMemo(() => buildReviewPlan(project, settings, tasks), [project, settings, tasks])
  const r = project.review

  function start() {
    setPlan({ plan: buildReviewPlan(project, settings, tasks), tasks })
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
            {tasks.length} av {project.tasks.length} valgt · meldingen blir {preview.messages.reduce((n, m) => n + m.text.length, 0).toLocaleString('nb-NO')} tegn
            {preview.messages.length > 1 ? ` i ${preview.messages.length} deler` : ''}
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
          title="Kvalitetskontroll med Copilot"
          plan={plan.plan}
          expect="kontroll"
          onReply={(json) => {
            const { review, warnings } = reviewFromJson(json, plan.tasks)
            if (!review.items.length && !review.summary) return { ok: false, message: 'Fant ingen tilbakemelding i svaret.', warnings }
            update((d) => void (d.review = review))
            const bad = review.items.filter((i) => i.severity !== 'ok').length
            return {
              ok: true,
              message: `Tilbakemelding på ${review.items.length} oppgaver hentet. ${bad} har merknader.`,
              warnings
            }
          }}
          onClose={() => setPlan(null)}
        />
      )}
    </div>
  )
}
