import { useEffect, useRef, useState } from 'react'
import { FILES_ONLY_TEXT, fileGroups, type PromptPlan } from '@shared/ai/prompts'
import { isOwnPrompt, looksLikeReply, parseReply, type ReplyKind } from '@shared/ai/parse'
import type { CopilotEvent } from '@shared/api'
import { copilotUri } from '@shared/settings'
import { useApp } from '../state'
import { errorText } from '../errors'

export interface ReplyOutcome {
  ok: boolean
  message: string
  warnings?: string[]
}

interface Props {
  title: string
  plan: PromptPlan
  expect: ReplyKind
  /** Handle the parsed JSON; return what happened */
  onReply: (json: unknown) => ReplyOutcome
  onClose: () => void
  /** Optional next step (e.g. next round of tasks) */
  next?: { label: string; run: () => void }
}

type StepId = 'start' | 'newchat' | 'model' | 'attach' | 'send' | 'wait' | 'read'
interface StepView {
  id: StepId
  text: string
  status: 'todo' | 'active' | 'done'
}

function planSteps(newChat: boolean, think: boolean, files: number, messages: number): StepView[] {
  const s: StepView[] = [{ id: 'start', text: 'Finner Copilot', status: 'todo' }]
  if (newChat) s.push({ id: 'newchat', text: 'Starter en ny samtale', status: 'todo' })
  if (think) s.push({ id: 'model', text: 'Velger Think deeper', status: 'todo' })
  if (files) s.push({ id: 'attach', text: `Legger ved ${files} fil${files === 1 ? '' : 'er'}`, status: 'todo' })
  s.push({ id: 'send', text: messages > 1 ? `Sender ${messages} meldinger` : 'Sender meldingen', status: 'todo' })
  s.push({ id: 'wait', text: 'Copilot tenker og skriver', status: 'todo' })
  s.push({ id: 'read', text: 'Henter svaret', status: 'todo' })
  return s
}

function clock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * One exchange with Copilot. On Windows the program drives the Copilot app
 * itself; otherwise (or if the lecturer prefers) it walks them through
 * copying the message and the reply.
 */
export function CopilotDialog({ title, plan, expect, onReply, onClose, next }: Props) {
  const { settings, setSettings } = useApp()
  const [autoAvailable, setAutoAvailable] = useState(false)
  const [mode, setMode] = useState<'auto' | 'manual'>('auto')
  const [runState, setRunState] = useState<'idle' | 'running' | 'error'>('idle')
  const [steps, setSteps] = useState<StepView[]>([])
  const [runWarnings, setRunWarnings] = useState<string[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [runAll, setRunAllState] = useState(true)
  const runAllRef = useRef(true)
  const setRunAll = (v: boolean) => {
    runAllRef.current = v
    setRunAllState(v)
  }
  const [copied, setCopied] = useState<number[]>([])
  const [shown, setShown] = useState<number | null>(null)
  const [paste, setPaste] = useState('')
  const [outcome, setOutcome] = useState<ReplyOutcome | null>(null)
  const [error, setError] = useState('')
  const [watching, setWatching] = useState(settings.watchClipboard)
  const [continuing, setContinuing] = useState(false)
  const lastClip = useRef<string>('')
  const own = useRef(new Set(plan.messages.map((m) => m.text)))
  const planRef = useRef(plan)
  const chatOpen = useRef(false)
  const continueAuto = useRef(false)
  const nextRef = useRef(next)
  nextRef.current = next
  const waitStart = useRef<number | null>(null)

  useEffect(() => {
    void window.api.copilotAutoAvailable().then((ok) => {
      setAutoAvailable(ok)
      const auto = ok && settings.autoCopilot
      setMode(auto ? 'auto' : 'manual')
      // The lecturer already asked for this by clicking; start right away
      if (auto) void runAuto()
    })
    return () => void window.api.cancelCopilot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A new plan (next round): reset, and carry on automatically if asked to
  useEffect(() => {
    planRef.current = plan
    own.current = new Set(plan.messages.map((m) => m.text))
    setCopied([])
    setOutcome(null)
    setError('')
    setPaste('')
    setRunState('idle')
    setSteps([])
    setContinuing(false)
    if (continueAuto.current) {
      continueAuto.current = false
      void runAuto()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan])

  // Clock while Copilot works
  useEffect(() => {
    if (runState !== 'running') return
    const t = setInterval(() => {
      if (waitStart.current) setElapsed(Math.round((Date.now() - waitStart.current) / 1000))
    }, 1000)
    return () => clearInterval(t)
  }, [runState])

  function accept(text: string, quiet: boolean): boolean {
    try {
      const r = parseReply(text)
      if (r.kind && r.kind !== expect) {
        if (!quiet)
          setError(expect === 'oppgaver' ? 'Dette ser ut som en kvalitetskontroll, ikke nye oppgaver.' : 'Dette ser ut som oppgaver, ikke en kvalitetskontroll.')
        return false
      }
      const res = onReply(r.json)
      setOutcome(res)
      setError(res.ok ? '' : res.message)
      return res.ok
    } catch (e) {
      if (!quiet) setError((e as Error).message)
      return false
    }
  }

  async function runAuto() {
    const p = planRef.current
    const files = chatOpen.current ? [] : p.attachments.map((a) => a.file ?? a.location)
    const newChat = !chatOpen.current
    setError('')
    setRunWarnings([])
    setElapsed(0)
    waitStart.current = null
    setSteps(planSteps(newChat, settings.thinkDeeper, files.length, p.messages.length))
    setRunState('running')
    const off = window.api.onCopilotEvent((ev: CopilotEvent) => {
      if (ev.event === 'warning') setRunWarnings((w) => [...w, ev.text])
      // Remember what Copilot takes, so the next run splits the files right away
      if (ev.event === 'filelimit' && ev.value < settings.filesPerMessage) setSettings({ ...settings, filesPerMessage: ev.value })
      if (ev.event !== 'step') return
      if (ev.id === 'wait') waitStart.current = Date.now()
      setSteps((cur) => {
        const idx = cur.findIndex((s) => s.id === ev.id)
        if (idx < 0) return cur
        // Steps can come again (files sent over several messages): later ones go back to waiting
        return cur.map((s, i) =>
          i < idx
            ? { ...s, status: 'done' }
            : i === idx
              ? { ...s, status: 'active', text: ev.id === 'send' || ev.id === 'wait' || ev.id === 'attach' ? ev.text : s.text }
              : { ...s, status: 'todo' }
        )
      })
    })
    try {
      const res = await window.api.runCopilot({
        // The script spreads the files over as many messages as Copilot needs
        messages: p.messages.map((m, i) => ({ text: m.text, attachments: i === 0 ? files : [] })),
        filesPerMessage: settings.filesPerMessage,
        filesOnlyText: FILES_ONLY_TEXT,
        newChat,
        thinkDeeper: settings.thinkDeeper,
        timeoutSec: 1200
      })
      if (!res.ok) {
        if (res.code === 'cancelled') {
          setRunState('idle')
          setSteps([])
        } else {
          setError(res.error)
          setRunState('error')
        }
        return
      }
      chatOpen.current = true
      setSteps((cur) => cur.map((s) => ({ ...s, status: 'done' })))
      setRunState('idle')
      const ok = accept(res.text, false)
      // Decide on the next round after the reply is in the quiz: `next` from when this
      // run started is out of date, and the round just finished may have been the last
      if (ok && runAllRef.current)
        setTimeout(() => {
          if (!nextRef.current) return
          continueAuto.current = true
          setContinuing(true)
          setTimeout(() => {
            if (continueAuto.current) nextRef.current?.run()
          }, 1500)
        }, 100)
    } catch (e) {
      setError(errorText(e))
      setRunState('error')
    } finally {
      off()
    }
  }

  // Watch the clipboard for a reply the lecturer copies by hand
  useEffect(() => {
    if (mode !== 'manual' || !watching || outcome?.ok) return
    let stop = false
    const check = async () => {
      if (stop) return
      try {
        const text = await window.api.readClipboard()
        if (text && text !== lastClip.current) {
          lastClip.current = text
          if (!own.current.has(text) && !isOwnPrompt(text) && looksLikeReply(text)) accept(text, false)
        }
      } catch {
        /* clipboard busy; try again */
      }
    }
    const tick = async () => {
      await check()
      if (!stop) setTimeout(tick, 1200)
    }
    const onFocus = () => void check()
    window.addEventListener('focus', onFocus)
    void window.api.readClipboard().then((t) => {
      lastClip.current = t
      setTimeout(tick, 1200)
    })
    return () => {
      stop = true
      window.removeEventListener('focus', onFocus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, watching, outcome?.ok, plan])

  async function copy(i: number) {
    await window.api.writeClipboard(plan.messages[i].text)
    lastClip.current = plan.messages[i].text
    setCopied((c) => [...new Set([...c, i])])
  }

  async function openCopilot() {
    try {
      await window.api.openCopilot(copilotUri(settings))
    } catch (e) {
      setError(`Fikk ikke åpnet Copilot (${errorText(e)}). Åpne Copilot selv fra oppgavelinjen.`)
    }
  }

  function close() {
    continueAuto.current = false
    void window.api.cancelCopilot()
    onClose()
  }

  const multi = plan.messages.length > 1
  const files = plan.attachments
  const groups = fileGroups(files, settings.filesPerMessage)

  const manual = (
    <>
      <ol className="steps">
        <li>
          <div className="row">
            <button onClick={openCopilot}>Åpne Copilot</button>
            <span>
              Start en <strong>ny samtale</strong> og velg <strong>Think deeper</strong>.
            </span>
          </div>
        </li>
        {files.length > 0 && groups.length === 1 && (
          <li>
            <strong>Legg ved disse filene i Copilot</strong> (plusstegnet, så «Upload files»):
            <AttachList files={files} />
          </li>
        )}
        {groups.length > 1 && (
          <li>
            <strong>Legg ved filene i Copilot</strong> (plusstegnet, så «Upload files»). Copilot tar bare {settings.filesPerMessage} filer per melding, så de
            går i {groups.length} omganger:
            <ol className="file-groups">
              {groups.map((g, gi) => (
                <li key={gi}>
                  <AttachList files={g} />
                  {gi < groups.length - 1 ? (
                    <div className="row">
                      <span>Send dem med denne teksten, og vent på «Mottatt»:</span>
                      <button onClick={() => void window.api.writeClipboard(FILES_ONLY_TEXT)}>Kopier teksten</button>
                    </div>
                  ) : (
                    <span className="muted">Disse sender du sammen med meldingen under.</span>
                  )}
                </li>
              ))}
            </ol>
          </li>
        )}
        <li>
          <p>
            {multi
              ? `Kopier og send én melding om gangen (${plan.messages.length} meldinger). Vent på svar mellom hver.`
              : 'Kopier meldingen, lim den inn i Copilot og send.'}
          </p>
          <div className="messages">
            {plan.messages.map((m, i) => (
              <div key={i} className={`message ${copied.includes(i) ? 'done' : ''}`}>
                <button className={copied.includes(i) ? '' : 'primary'} onClick={() => copy(i)}>
                  {copied.includes(i) ? '✓ Kopiert' : multi ? `Kopier melding ${i + 1}` : 'Kopier meldingen'}
                </button>
                <span className="muted small">{m.text.length.toLocaleString('nb-NO')} tegn</span>
                <button className="link" onClick={() => setShown(shown === i ? null : i)}>
                  {shown === i ? 'Skjul' : 'Vis'}
                </button>
                {shown === i && <pre className="prompt-preview">{m.text}</pre>}
              </div>
            ))}
          </div>
        </li>
        <li>
          Klikk <strong>kopier</strong>-knappen under hele svaret i Copilot (to ark, til venstre for tommelen).{' '}
          {watching && (
            <span className="watching">
              <span className="pulse" /> Programmet henter svaret selv.
            </span>
          )}
          <label className="inline small">
            <input type="checkbox" checked={watching} onChange={(e) => setWatching(e.target.checked)} /> Hent svaret automatisk fra utklippstavlen
          </label>
        </li>
      </ol>
      <details className="manual-paste">
        <summary>Lim inn svaret selv</summary>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Lim inn hele svaret fra Copilot her (Ctrl+V)" />
        <div className="row end">
          <button
            onClick={async () => {
              const t = await window.api.readClipboard()
              setPaste(t)
              accept(t, false)
            }}
          >
            Hent fra utklippstavlen
          </button>
          <button className="primary" disabled={!paste.trim()} onClick={() => accept(paste, false)}>
            Bruk svaret
          </button>
        </div>
      </details>
    </>
  )

  return (
    <div className="modal-back">
      <div className="modal copilot">
        <header>
          <h2>{title}</h2>
          <button className="close" onClick={close} aria-label="Lukk">
            ×
          </button>
        </header>
        <div className="modal-body">
          {outcome?.ok ? (
            <div className="outcome">
              <p className="ok-big">✓ {outcome.message}</p>
              {outcome.warnings && outcome.warnings.length > 0 && (
                <div className="warnings">
                  <strong>Se over dette:</strong>
                  <ul>
                    {outcome.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              {continuing && next ? (
                <div className="row end">
                  <span className="muted">Fortsetter med neste runde.</span>
                  <button
                    onClick={() => {
                      continueAuto.current = false
                      setContinuing(false)
                      setRunAll(false)
                    }}
                  >
                    Stopp her
                  </button>
                </div>
              ) : (
                <div className="row end">
                  {next && (
                    <button
                      className="primary"
                      onClick={() => {
                        if (mode === 'auto' && autoAvailable) continueAuto.current = true
                        next.run()
                      }}
                    >
                      {next.label}
                    </button>
                  )}
                  <button className={next ? '' : 'primary'} onClick={close}>
                    Ferdig
                  </button>
                </div>
              )}
            </div>
          ) : mode === 'auto' && autoAvailable ? (
            <div className="auto">
              {runState === 'idle' && steps.length === 0 && (
                <>
                  <p className="lead">
                    Oppgaveverksted åpner Copilot-appen
                    {files.length > 0 && !chatOpen.current ? `, legger ved ${files.length} fil${files.length === 1 ? '' : 'er'}` : ''}, sender meldingen og henter
                    svaret. Du ser alt som skjer i Copilot.
                  </p>
                  <div className="row">
                    <button className="primary big" onClick={() => void runAuto()}>
                      Kjør i Copilot
                    </button>
                    {next && (
                      <label className="inline">
                        <input type="checkbox" checked={runAll} onChange={(e) => setRunAll(e.target.checked)} /> Kjør alle rundene etter hverandre
                      </label>
                    )}
                  </div>
                  <p className="hands-off">
                    <strong>Ikke bruk mus og tastatur mens programmet styrer Copilot.</strong> Programmet skriver i Copilot-vinduet, og det
                    du gjør samtidig, kan havne på feil sted. Et rødt varsel øverst på skjermen viser når det pågår, og har en Avbryt-knapp.
                  </p>
                </>
              )}
              {steps.length > 0 && (
                <ol className="stepper">
                  {steps.map((s) => (
                    <li key={s.id} className={s.status}>
                      <span className="mark">{s.status === 'done' ? '✓' : s.status === 'active' ? <span className="spinner" /> : ''}</span>
                      <span>
                        {s.text}
                        {s.id === 'wait' && s.status === 'active' && <span className="muted"> ({clock(elapsed)})</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {runState === 'running' && (
                <p className="hands-off">
                  <strong>Ikke bruk mus og tastatur nå.</strong> Copilot må ligge foran til svaret er hentet. Oppgaveverksted kommer tilbake av
                  seg selv.
                </p>
              )}
              {runState === 'running' && next && (
                <label className="inline small">
                  <input type="checkbox" checked={runAll} onChange={(e) => setRunAll(e.target.checked)} /> Fortsett med neste runde når denne er ferdig
                </label>
              )}
              {runWarnings.length > 0 && (
                <div className="warnings">
                  {runWarnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
              {error && <div className="error">{error}</div>}
              <div className="row end">
                {runState === 'running' && (
                  <button
                    onClick={() => {
                      continueAuto.current = false
                      void window.api.cancelCopilot()
                    }}
                  >
                    Avbryt
                  </button>
                )}
                {runState !== 'running' && steps.length > 0 && (
                  <button className="primary" onClick={() => void runAuto()}>
                    Prøv igjen
                  </button>
                )}
              </div>
              {runState !== 'running' && (
                <p className="switch">
                  <button className="link" onClick={() => setMode('manual')}>
                    Gjør det selv i Copilot i stedet
                  </button>
                </p>
              )}
            </div>
          ) : (
            <>
              {manual}
              {error && <div className="error">{error}</div>}
              {autoAvailable && (
                <p className="switch">
                  <button className="link" onClick={() => setMode('auto')}>
                    La programmet kjøre Copilot
                  </button>
                </p>
              )}
            </>
          )}
          {plan.notes.length > 0 && !outcome?.ok && (
            <div className="warnings">
              {plan.notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function AttachList({ files }: { files: PromptPlan['attachments'] }) {
  return (
    <ul className="attach">
      {files.map((a) => (
        <li key={a.id}>
          {a.label}{' '}
          <button className="link" onClick={() => window.api.showInFolder(a.file ?? a.location)}>
            Vis i mappe
          </button>
        </li>
      ))}
    </ul>
  )
}
