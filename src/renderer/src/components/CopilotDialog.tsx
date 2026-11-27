import { useEffect, useRef, useState } from 'react'
import type { PromptPlan } from '@shared/ai/prompts'
import { isOwnPrompt, looksLikeReply, parseReply, type ReplyKind } from '@shared/ai/parse'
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

/**
 * Walks the lecturer through one exchange with Copilot:
 * open Copilot → paste the message(s) → copy the reply → the program reads it.
 */
export function CopilotDialog({ title, plan, expect, onReply, onClose, next }: Props) {
  const { settings } = useApp()
  const [copied, setCopied] = useState<number[]>([])
  const [shown, setShown] = useState<number | null>(null)
  const [paste, setPaste] = useState('')
  const [outcome, setOutcome] = useState<ReplyOutcome | null>(null)
  const [error, setError] = useState('')
  const [watching, setWatching] = useState(settings.watchClipboard)
  const lastClip = useRef<string>('')
  const own = useRef(new Set(plan.messages.map((m) => m.text)))

  useEffect(() => {
    own.current = new Set(plan.messages.map((m) => m.text))
    setCopied([])
    setOutcome(null)
    setError('')
    setPaste('')
  }, [plan])

  function accept(text: string, fromClipboard: boolean): boolean {
    try {
      const r = parseReply(text)
      if (r.kind && r.kind !== expect) {
        if (!fromClipboard)
          setError(expect === 'oppgaver' ? 'Dette ser ut som en kvalitetskontroll, ikke nye oppgaver.' : 'Dette ser ut som oppgaver, ikke en kvalitetskontroll.')
        return false
      }
      const res = onReply(r.json)
      setOutcome(res)
      setError(res.ok ? '' : res.message)
      return res.ok
    } catch (e) {
      if (!fromClipboard) setError((e as Error).message)
      return false
    }
  }

  // Watch the clipboard for Copilot's reply
  useEffect(() => {
    if (!watching || outcome?.ok) return
    let stop = false
    const check = async () => {
      if (stop) return
      try {
        const text = await window.api.readClipboard()
        if (text && text !== lastClip.current) {
          lastClip.current = text
          const isOwn = own.current.has(text) || isOwnPrompt(text)
          if (!isOwn && looksLikeReply(text)) accept(text, false)
        }
      } catch {
        /* clipboard busy; try again */
      }
    }
    const tick = async () => {
      await check()
      if (!stop) setTimeout(tick, 1200)
    }
    // Also look the moment the lecturer comes back to the window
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
  }, [watching, outcome?.ok, plan])

  async function copy(i: number) {
    await window.api.writeClipboard(plan.messages[i].text)
    lastClip.current = plan.messages[i].text
    setCopied((c) => [...new Set([...c, i])])
  }

  async function openCopilot() {
    try {
      await window.api.openCopilot(copilotUri(settings))
    } catch (e) {
      setError(`Fikk ikke åpnet Copilot (${errorText(e)}). Åpne Copilot selv fra oppgavelinjen, eller velg en annen måte under Innstillinger.`)
    }
  }

  const multi = plan.messages.length > 1

  return (
    <div className="modal-back">
      <div className="modal copilot">
        <header>
          <h2>{title}</h2>
          <button className="close" onClick={onClose} aria-label="Lukk">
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
              <div className="row end">
                {next && (
                  <button className="primary" onClick={next.run}>
                    {next.label}
                  </button>
                )}
                <button className={next ? '' : 'primary'} onClick={onClose}>
                  Ferdig
                </button>
              </div>
            </div>
          ) : (
            <>
              <ol className="steps">
                <li>
                  <div className="row">
                    <button className="primary" onClick={openCopilot}>
                      Åpne Copilot
                    </button>
                    <span>
                      Start en <strong>ny samtale</strong>, og velg <strong>Think Deeper</strong> (tenk grundig) og den beste modellen før du limer inn.
                    </span>
                  </div>
                </li>
                {plan.attachments.length > 0 && (
                  <li>
                    <strong>Legg ved disse filene i Copilot</strong> (dra dem inn i samtalen, eller bruk binders-knappen):
                    <ul className="attach">
                      {plan.attachments.map((a) => (
                        <li key={a.id}>
                          {a.label}{' '}
                          <button className="link" onClick={() => window.api.showInFolder(a.file ?? a.location)}>
                            Vis i mappe
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                )}
                <li>
                  {multi ? (
                    <p>
                      Meldingen er delt i {plan.messages.length} deler fordi den er lang. Kopier og lim inn én om gangen (Ctrl+V, så Enter). Vent på at Copilot svarer
                      «Mottatt» før du limer inn neste.
                    </p>
                  ) : (
                    <p>Kopier meldingen, lim den inn i Copilot (Ctrl+V) og send.</p>
                  )}
                  <div className="messages">
                    {plan.messages.map((m, i) => (
                      <div key={i} className={`message ${copied.includes(i) ? 'done' : ''}`}>
                        <button className={copied.includes(i) ? '' : 'primary'} onClick={() => copy(i)}>
                          {copied.includes(i) ? '✓ Kopiert' : 'Kopier'} {multi ? m.label.toLowerCase() : 'meldingen'}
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
                  Når Copilot er ferdig: klikk <strong>Kopier</strong>-knappen under hele svaret (ikonet med to ark, til venstre for tommelen), ikke ikonet øverst i
                  kodeblokken.{' '}
                  {watching ? (
                    <span className="watching">
                      <span className="pulse" /> Programmet følger med på utklippstavlen og henter svaret selv.
                    </span>
                  ) : (
                    <span>Lim det så inn under.</span>
                  )}
                  <label className="inline small">
                    <input type="checkbox" checked={watching} onChange={(e) => setWatching(e.target.checked)} /> Hent svaret automatisk
                  </label>
                </li>
              </ol>
              {plan.notes.length > 0 && (
                <div className="warnings">
                  {plan.notes.map((n, i) => (
                    <p key={i}>{n}</p>
                  ))}
                </div>
              )}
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
              {error && <div className="error">{error}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
