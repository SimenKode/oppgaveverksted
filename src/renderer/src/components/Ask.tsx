// Questions and notices in the program's own window, with buttons that say
// what they do (instead of the browser's OK/Avbryt boxes).
import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface AskButton<T extends string> {
  value: T
  label: string
  primary?: boolean
  danger?: boolean
}

interface Request {
  title: string
  message: ReactNode
  list?: string[]
  buttons: AskButton<string>[]
  /** Value for Escape and the close button */
  cancel: string
  resolve: (v: string) => void
}

let show: ((r: Request) => void) | null = null

/** Ask the lecturer; resolves with the value of the button pressed (or `cancel` on Escape) */
export function ask<T extends string>(opts: { title: string; message: ReactNode; list?: string[]; buttons: AskButton<T>[]; cancel: T }): Promise<T> {
  return new Promise((resolve) => {
    if (!show) return resolve(opts.cancel)
    show({ ...opts, resolve: resolve as (v: string) => void })
  })
}

/** A notice with one button */
export async function notice(title: string, message: ReactNode, list?: string[]): Promise<void> {
  await ask({ title, message, list, buttons: [{ value: 'ok', label: 'Lukk', primary: true }], cancel: 'ok' })
}

/** Mounted once in the app */
export function AskHost() {
  const [req, setReq] = useState<Request | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    show = setReq
    return () => {
      show = null
    }
  }, [])
  useEffect(() => {
    if (!req) return
    const before = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLButtonElement>('button.primary, .ask-buttons button')?.focus()
    return () => before?.focus?.()
  }, [req])
  if (!req) return null
  const done = (v: string) => {
    setReq(null)
    req.resolve(v)
  }
  return (
    <div
      className="modal-back"
      onKeyDown={(e) => {
        if (e.key === 'Escape') done(req.cancel)
        if (e.key === 'Tab') {
          // Keep the keyboard inside the question
          const bs = [...(box.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
          const i = bs.indexOf(document.activeElement as HTMLButtonElement)
          const next = e.shiftKey ? (i <= 0 ? bs.length - 1 : i - 1) : (i + 1) % bs.length
          bs[next]?.focus()
          e.preventDefault()
        }
      }}
    >
      <div className="modal ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" ref={box}>
        <header>
          <h2 id="ask-title">{req.title}</h2>
          <button className="close" aria-label="Lukk" onClick={() => done(req.cancel)}>
            ×
          </button>
        </header>
        <div className="modal-body">
          <div className="ask-message">{req.message}</div>
          {req.list && req.list.length > 0 && (
            <ul className="ask-list">
              {req.list.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          <div className="ask-buttons">
            {req.buttons.map((b) => (
              <button key={b.value} className={b.primary ? 'primary' : b.danger ? 'danger' : ''} onClick={() => done(b.value)}>
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
