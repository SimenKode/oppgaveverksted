import { useMemo, useState } from 'react'
import { useApp } from '../state'
import type { BloomLevel, Difficulty, Order, QuestionType } from '@shared/model'
import { CREATABLE_TYPES, TYPE_LABELS, projectPoints, taskPoints } from '@shared/model'
import { buildGenerationPlan, orderedTaskCount, roundCount } from '@shared/ai/prompts'
import { aiTasksToTasks } from '@shared/ai/schema'
import { CopilotDialog } from '../components/CopilotDialog'
import { NumberInput } from '../components/NumberInput'
import { fmt } from '@shared/scoring'

const LEVELS: BloomLevel[] = ['huske', 'forstå', 'anvende', 'analysere', 'vurdere', 'skape']
const TYPE_HINTS: Partial<Record<QuestionType, string>> = {
  mcq: 'Blokk-UI. Selvrettende.',
  classification: 'Erstatter matchliste, sortering og fyll ut med dra og slipp.',
  cloze: 'Korte, entydige svar som rettes automatisk.',
  imagelabel: 'Du legger inn bildet selv etterpå.',
  drawing: 'Rettes manuelt.',
  passage: 'Felles tekst øverst i sammensatte oppgaver. 0 poeng.'
}

export function OrderView() {
  const { project, update, settings, select, setView } = useApp()
  const o = project.order
  const [round, setRound] = useState<number | null>(null)
  const set = (f: (o: Order) => void) => update((d) => f(d.order))
  const total = orderedTaskCount(o)
  const points = o.mode === 'free' ? o.free.totalPoints : o.types.reduce((s, t) => s + t.count * t.points, 0)
  const rounds = roundCount(o, settings)
  // Build the plan once per round (not on every render, which would reset the dialog)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (round === null ? null : buildGenerationPlan(project, settings, round)), [round])
  const ready = project.sources.filter((s) => s.include && (s.status === 'ready' || s.mode === 'attach')).length

  return (
    <div className="page">
      <h1>Bestilling</h1>
      <p className="lead">Beskriv oppgavene du vil ha. Programmet sender bestillingen til Copilot og henter oppgavene fra svaret.</p>

      <section className="card">
        <h2>Hvordan vil du bestille?</h2>
        <label className="inline">
          <input type="radio" checked={o.mode === 'free'} onChange={() => set((oo) => void (oo.mode = 'free'))} />
          <span>
            <strong>Fri fordeling:</strong> du oppgir antall oppgaver og totalpoeng, og Copilot lager en variert prøve med typene du tillater.
          </span>
        </label>
        <label className="inline">
          <input type="radio" checked={o.mode === 'types'} onChange={() => set((oo) => void (oo.mode = 'types'))} />
          <span>
            <strong>Bestemt antall per type:</strong> du bestemmer nøyaktig hvor mange av hver type, og poeng for hver.
          </span>
        </label>
      </section>

      {o.mode === 'free' && (
        <section className="card">
          <h2>Fri fordeling</h2>
          <div className="row">
            <label className="inline">
              Antall oppgaver
              <NumberInput value={o.free.taskCount} min={1} step={1} onChange={(v) => set((oo) => void (oo.free.taskCount = v))} />
            </label>
            <label className="inline">
              Totalpoeng
              <NumberInput value={o.free.totalPoints} min={1} step={1} onChange={(v) => set((oo) => void (oo.free.totalPoints = v))} />
            </label>
            <label className="inline">
              Hvorav sammensatte oppgaver (passasje + a, b, c)
              <NumberInput value={o.free.compositeCount} min={0} step={1} onChange={(v) => set((oo) => void (oo.free.compositeCount = v))} />
            </label>
          </div>
          <div className="field-label">Typer Copilot kan bruke</div>
          <div className="chips">
            {CREATABLE_TYPES.filter((t) => t !== 'passage').map((t) => (
              <label key={t} className={`chip ${o.free.allowedTypes.includes(t) ? 'on' : ''}`} title={TYPE_HINTS[t]}>
                <input
                  type="checkbox"
                  checked={o.free.allowedTypes.includes(t)}
                  onChange={(e) =>
                    set((oo) => {
                      oo.free.allowedTypes = e.target.checked ? [...oo.free.allowedTypes, t] : oo.free.allowedTypes.filter((x) => x !== t)
                    })
                  }
                />
                {TYPE_LABELS[t]}
              </label>
            ))}
          </div>
          <p>
            <strong>
              Ca. {total} oppgaver, {fmt(points)} poeng.
            </strong>{' '}
            {project.tasks.length > 0 && (
              <span className="muted">
                Prøven har allerede {project.tasks.length} oppgaver; Copilot lager bare det som mangler.
              </span>
            )}{' '}
            {rounds > 1 && <span className="muted">Copilot lager dem i runder à {settings.perRound}, så svarene ikke blir for lange.</span>}
          </p>
        </section>
      )}

      {o.mode === 'types' && (
      <section className="card">
        <h2>Oppgavetyper</h2>
        <table className="types">
          <thead>
            <tr>
              <th>Type</th>
              <th>Antall</th>
              <th>Poeng hver</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {CREATABLE_TYPES.map((t) => {
              const row = o.types.find((x) => x.type === t)
              return (
                <tr key={t} className={row && row.count > 0 ? '' : 'dim'}>
                  <td>
                    {TYPE_LABELS[t]}
                    {TYPE_HINTS[t] && <div className="muted small">{TYPE_HINTS[t]}</div>}
                  </td>
                  <td>
                    <NumberInput
                      value={row?.count ?? 0}
                      min={0}
                      step={1}
                      onChange={(v) =>
                        set((oo) => {
                          const r = oo.types.find((x) => x.type === t)
                          if (r) r.count = v
                          else oo.types.push({ type: t, count: v, points: t === 'essay' || t === 'mathessay' || t === 'chemessay' ? 2 : t === 'passage' ? 0 : 1 })
                        })
                      }
                    />
                  </td>
                  <td>
                    {t === 'passage' ? (
                      '–'
                    ) : (
                      <NumberInput
                        value={row?.points ?? 1}
                        min={0}
                        step={0.25}
                        onChange={(v) =>
                          set((oo) => {
                            const r = oo.types.find((x) => x.type === t)
                            if (r) r.points = v
                            else oo.types.push({ type: t, count: 0, points: v })
                          })
                        }
                      />
                    )}
                  </td>
                  <td className="muted small">{row && row.count > 0 && t !== 'passage' ? `${fmt(row.count * row.points)} poeng` : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p>
          <strong>
            Til sammen {total} oppgaver, {fmt(points)} poeng.
          </strong>{' '}
          {rounds > 1 && <span className="muted">Copilot lager dem i {rounds} runder à {settings.perRound}, så svarene ikke blir for lange.</span>}
        </p>
      </section>
      )}

      <section className="card grid2">
        <div>
          <h2>Nivå</h2>
          <div className="muted small">Taksonominivå (Bloom). Velg ett eller flere.</div>
          <div className="chips">
            {LEVELS.map((l) => (
              <label key={l} className={`chip ${o.levels.includes(l) ? 'on' : ''}`}>
                <input
                  type="checkbox"
                  checked={o.levels.includes(l)}
                  onChange={(e) =>
                    set((oo) => {
                      oo.levels = e.target.checked ? [...oo.levels, l] : oo.levels.filter((x) => x !== l)
                    })
                  }
                />
                {l}
              </label>
            ))}
          </div>
          <label>
            Vanskegrad
            <select value={o.difficulty} onChange={(e) => set((oo) => void (oo.difficulty = e.target.value as Difficulty))}>
              <option value="lett">Lett</option>
              <option value="middels">Middels</option>
              <option value="vanskelig">Vanskelig</option>
              <option value="blandet">Blandet</option>
            </select>
          </label>
          <label>
            Språk
            <select value={o.language} onChange={(e) => set((oo) => void (oo.language = e.target.value as Order['language']))}>
              <option value="bokmål">Bokmål</option>
              <option value="nynorsk">Nynorsk</option>
              <option value="engelsk">Engelsk</option>
            </select>
          </label>
          <label>
            Målgruppe
            <input value={o.audience} onChange={(e) => set((oo) => void (oo.audience = e.target.value))} />
          </label>
        </div>
        <div>
          <h2>Flervalg</h2>
          <label>
            Antall riktige svar
            <select value={o.correctAnswers} onChange={(e) => set((oo) => void (oo.correctAnswers = e.target.value as Order['correctAnswers']))}>
              <option value="en">Ett riktig</option>
              <option value="flere">Flere riktige</option>
              <option value="blandet">Blandet</option>
            </select>
          </label>
          <label>
            Gale alternativer i tillegg til de riktige (n + antall)
            <NumberInput value={o.wrongOptionsExtra} min={1} step={1} onChange={(v) => set((oo) => void (oo.wrongOptionsExtra = v))} />
            <span className="muted small">Forfattermanualen anbefaler n + 5: 2 riktige gir 7 alternativer.</span>
          </label>
          <label className="inline">
            <input type="checkbox" checked={o.announceCorrectCount} onChange={(e) => set((oo) => void (oo.announceCorrectCount = e.target.checked))} />
            Skriv «(n rette svar)» i oppgaveteksten
          </label>
          <label>
            Kvaliteten på de gale alternativene
            <textarea rows={4} value={o.distractorQuality} onChange={(e) => set((oo) => void (oo.distractorQuality = e.target.value))} />
          </label>
          <h2>Essay</h2>
          <label>
            Ordgrense
            <NumberInput value={o.essayMaxWords} min={0} step={10} onChange={(v) => set((oo) => void (oo.essayMaxWords = v))} />
          </label>
        </div>
      </section>

      <section className="card">
        <h2>Innhold</h2>
        <label>
          Faglig fokus
          <textarea rows={3} placeholder="Temaer, kapitler eller læringsutbytte oppgavene skal dekke" value={o.focus} onChange={(e) => set((oo) => void (oo.focus = e.target.value))} />
        </label>
        <label>
          Andre ønsker
          <textarea
            rows={3}
            placeholder="F.eks. bruk eksempler fra byggeplassen, unngå regneoppgaver, ta med en sammensatt oppgave med passasje"
            value={o.extra}
            onChange={(e) => set((oo) => void (oo.extra = e.target.value))}
          />
        </label>
      </section>

      <div className="actionbar">
        <span className="muted">
          {ready} kilde{ready === 1 ? '' : 'r'} tas med. {project.tasks.length > 0 && `${project.tasks.length} oppgaver finnes fra før; Copilot får titlene for å unngå overlapp.`}
        </span>
        <button className="primary big" disabled={total === 0} onClick={() => setRound(0)}>
          Lag oppgaver med Copilot
        </button>
      </div>

      {round !== null && plan && (
        <CopilotDialog
          title={rounds > 1 ? `Lag oppgaver med Copilot (runde ${round + 1}${o.mode === 'types' ? ` av ${rounds}` : ''})` : 'Lag oppgaver med Copilot'}
          plan={plan}
          expect="oppgaver"
          onReply={(json) => {
            const { tasks, warnings } = aiTasksToTasks(json)
            if (!tasks.length)
              return {
                ok: false,
                message:
                  'Copilot svarte, men ikke med oppgaver. Se svaret i Copilot: kanskje stiller den et spørsmål, eller den har laget en egen quiz. Trykk «Prøv igjen», gjerne etter at du har lagt inn emnebeskrivelse og pensum.',
                warnings
              }
            update((d) => {
              for (const t of tasks) {
                for (const p of t.parts) if (p.type === 'mcq') p.announceCorrectCount = d.order.announceCorrectCount
                d.tasks.push(t)
              }
            })
            select(tasks[0].id)
            // When the quiz is complete, the total must match the order (free mode counts the whole quiz)
            const sum = projectPoints(project) + tasks.reduce((n, t) => n + taskPoints(t), 0)
            if (o.mode === 'free' && project.tasks.length + tasks.length >= o.free.taskCount && Math.abs(sum - o.free.totalPoints) > 0.001)
              warnings.push(`Prøven gir nå ${fmt(sum)} poeng, men du bestilte ${fmt(o.free.totalPoints)}. Juster poengene i oppgavelista.`)
            return { ok: true, message: `La til ${tasks.length} oppgave${tasks.length === 1 ? '' : 'r'}.`, warnings }
          }}
          onClose={() => {
            setRound(null)
            setView('oppgaver')
          }}
          next={
            (o.mode === 'free' ? project.tasks.length < o.free.taskCount : round + 1 < rounds)
              ? { label: o.mode === 'free' ? 'Neste runde' : `Neste runde (${round + 2} av ${rounds})`, run: () => setRound(round + 1) }
              : undefined
          }
        />
      )}
    </div>
  )
}
