import { useState } from 'react'
import { useApp } from '../state'
import type { Source, SourceRole } from '@shared/model'
import { uid } from '@shared/model'
import { errorText } from '../errors'
import { GrowText } from '../components/GrowText'
import { UsnCoursePicker } from '../components/UsnCoursePicker'
import { termLabel } from '@shared/usn'

function fileName(p: string): string {
  return p.split(/[\\/]/).pop() || p
}

export function SourcesView() {
  const { project, update, setView, settings } = useApp()
  const fresh = !project.sources.length && !project.tasks.length
  return (
    <div className="page">
      {fresh && (
        <section className="card welcome">
          <h2>Velkommen til Oppgaveverksted</h2>
          <p>Programmet hjelper deg å lage oppgaver til WISEflow og Canvas, med Copilot som KI-hjelper. Slik går du fram:</p>
          <ol>
            <li>
              <strong>Emne og pensum</strong> (her): legg inn emnebeskrivelsen og pensumet som lenker eller filer.
            </li>
            <li>
              <strong>Bestilling</strong>: si hvor mange oppgaver du vil ha, og hva slags. Programmet lager meldingen til Copilot og henter oppgavene fra svaret.
            </li>
            <li>
              <strong>Oppgaver</strong>: les og rediger oppgavene. Velg oppgaver og be Copilot om faglig godkjenning eller en ny versjon.
            </li>
            <li>
              <strong>Kvalitetskontroll</strong>: la Copilot lese gjennom hele settet som en kritisk fagfelle.
            </li>
            <li>
              <strong>Eksport</strong>: lagre til WISEflow, Canvas eller Word.
            </li>
          </ol>
          <p className="muted">
            Har du oppgaver i WISEflow fra før, kan du åpne en JSON-eksport med <strong>Åpne</strong> øverst. Copilot-appen må være installert, og du må være
            logget inn i den. Programmet sender ingenting til KI-tjenester selv.
          </p>
          {!settings.usn && (
            <p className="muted">
              Jobber du ved USN? Slå på USN-oppsett under{' '}
              <button className="linklike" onClick={() => setView('innstillinger')}>
                Innstillinger
              </button>{' '}
              for å finne emneplanen med et søk.
            </p>
          )}
        </section>
      )}
      <h1>Emne og pensum</h1>
      <p className="lead">
        Legg inn emnet og pensumet oppgavene skal bygge på. Programmet henter teksten og tar den med i meldingen til Copilot. Store filer kan du i stedet legge ved
        direkte i Copilot.
      </p>
      <div className="card grid3">
        <label>
          Emnekode
          <input value={project.courseCode} placeholder="f.eks. BYG1001" onChange={(e) => update((d) => void (d.courseCode = e.target.value))} />
        </label>
        <label>
          Navn på prøven
          <GrowText value={project.title} onChange={(v) => update((d) => void (d.title = v))} />
        </label>
        <label>
          Semester
          <input value={project.semester} placeholder="f.eks. 2027 vår" onChange={(e) => update((d) => void (d.semester = e.target.value))} />
        </label>
      </div>
      <SourceList role="course" title="Emnebeskrivelse" help="Lenke til emnesiden eller emnebeskrivelsen som PDF. Læringsutbyttet herfra styrer oppgavene." />
      <SourceList role="syllabus" title="Pensum" help="Lenker og filer (PDF, Word, PowerPoint, tekst): bøker, kapitler, forelesninger, artikler." />
    </div>
  )
}

function SourceList({ role, title, help }: { role: SourceRole; title: string; help: string }) {
  const { project, update, toast, settings } = useApp()
  const [url, setUrl] = useState('')
  const list = project.sources.filter((s) => s.role === role)

  const patch = (id: string, f: (s: Source) => void) =>
    update((d) => {
      const s = d.sources.find((x) => x.id === id)
      if (s) f(s)
    })

  async function read(src: Source) {
    patch(src.id, (s) => {
      s.status = 'reading'
      s.error = undefined
    })
    try {
      if (src.kind === 'url') {
        const page = await window.api.fetchUrl(src.location)
        patch(src.id, (s) => {
          s.text = page.text
          s.status = 'ready'
          s.file = page.file
          if (!s.label || s.label === s.location) s.label = page.title || s.location
          if (page.file && page.text.length > 60000 && s.mode === 'text') s.mode = 'attach'
        })
        if (page.file && page.text.length > 60000)
          toast(`«${page.title}» er stor (${page.text.length.toLocaleString('nb-NO')} tegn). Den er lastet ned og satt til å legges ved i Copilot.`)
      } else {
        const text = await window.api.readSourceFile(src.location)
        patch(src.id, (s) => {
          s.text = text
          s.status = 'ready'
          if (text.length > 60000 && s.mode === 'text') s.mode = 'attach'
        })
        if (text.length > 60000) toast(`«${src.label}» er stor (${text.length.toLocaleString('nb-NO')} tegn). Den er satt til å legges ved i Copilot.`)
      }
    } catch (e) {
      const msg = errorText(e)
      patch(src.id, (s) => {
        s.status = 'error'
        s.error = msg
      })
    }
  }

  function addUrl(raw = url, label = '') {
    const u = raw.trim()
    if (!u) return
    const location = /^https?:\/\//i.test(u) ? u : `https://${u}`
    if (list.some((s) => s.location === location)) {
      toast('Den lenken er allerede lagt til.')
      return
    }
    const src: Source = { id: uid(), role, kind: 'url', location, label: label || location, text: '', status: 'new', include: true, mode: 'text' }
    update((d) => void d.sources.push(src))
    setUrl('')
    void read(src)
  }

  async function addFiles() {
    const paths = await window.api.pickSourceFiles()
    for (const p of paths) {
      const src: Source = { id: uid(), role, kind: 'file', location: p, label: fileName(p), text: '', status: 'new', include: true, mode: 'text' }
      update((d) => void d.sources.push(src))
      void read(src)
    }
  }

  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted">{help}</p>
      {role === 'course' && settings.usn && (
        <UsnCoursePicker
          initialCode={project.courseCode}
          onPick={(c) => {
            update((d) => {
              d.courseCode = c.code
              d.semester = termLabel(c.year, c.semester)
            })
            addUrl(c.url, `Emneplan ${c.code}${c.name ? ` ${c.name}` : ''} (${termLabel(c.year, c.semester)})`)
          }}
        />
      )}
      <div className="row">
        <input
          className="grow"
          placeholder="Lim inn en lenke som begynner med https://"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addUrl()}
        />
        <button onClick={() => addUrl()}>Legg til lenke</button>
        <button onClick={addFiles}>Legg til filer</button>
      </div>
      {list.length === 0 && <p className="empty">Ingen kilder ennå.</p>}
      <ul className="sources">
        {list.map((s) => (
          <SourceRow key={s.id} s={s} onRead={() => read(s)} patch={(f) => patch(s.id, f)} />
        ))}
      </ul>
    </section>
  )
}

function SourceRow({ s, onRead, patch }: { s: Source; onRead: () => void; patch: (f: (s: Source) => void) => void }) {
  const { update } = useApp()
  const [open, setOpen] = useState(false)
  return (
    <li className={`source ${s.status}`}>
      <div className="row">
        <input type="checkbox" checked={s.include} title="Ta med i meldingene til Copilot" onChange={(e) => patch((x) => void (x.include = e.target.checked))} />
        <span className="kind">{s.kind === 'url' ? 'Lenke' : 'Fil'}</span>
        <GrowText className="grow label-input" value={s.label} onChange={(v) => patch((x) => void (x.label = v))} />
        <span className="status">
          {s.status === 'reading' && 'Leser'}
          {s.status === 'ready' && `${s.text.length.toLocaleString('nb-NO')} tegn`}
          {s.status === 'error' && 'Feil'}
          {s.status === 'new' && 'Ikke lest'}
        </span>
        <select
          value={s.mode}
          onChange={(e) => patch((x) => void (x.mode = e.target.value as Source['mode']))}
          title="Hvordan Copilot får innholdet"
          disabled={s.kind === 'url' && !s.file}
        >
          <option value="text">Teksten limes inn</option>
          {(s.kind === 'file' || s.file) && <option value="attach">Jeg legger ved fila i Copilot</option>}
        </select>
        <button onClick={() => setOpen(!open)}>{open ? 'Skjul tekst' : 'Vis tekst'}</button>
        <button onClick={onRead} disabled={s.status === 'reading'}>
          Les på nytt
        </button>
        {(s.kind === 'file' || s.file) && <button onClick={() => window.api.showInFolder(s.file ?? s.location)}>Vis i mappe</button>}
        <button className="danger" onClick={() => update((d) => void (d.sources = d.sources.filter((x) => x.id !== s.id)))}>
          Fjern
        </button>
      </div>
      <div className="muted small path">{s.location}</div>
      {s.error && <div className="error">{s.error}</div>}
      {open && (
        <textarea
          className="source-text"
          value={s.text}
          onChange={(e) => patch((x) => void (x.text = e.target.value))}
          placeholder="Teksten som tas med. Du kan rette eller korte den ned her."
        />
      )}
    </li>
  )
}
