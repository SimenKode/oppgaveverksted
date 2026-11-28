import { useCallback, useEffect, useState } from 'react'
import { AppProvider, useApp, type View } from './state'
import { emptyProject, projectPoints } from '@shared/model'
import { loadText, serializeProject, withFreshIds } from '@shared/projectIo'
import { lintProject } from '@shared/lint'
import { SourcesView } from './views/SourcesView'
import { OrderView } from './views/OrderView'
import { TasksView } from './views/TasksView'
import { ReviewView } from './views/ReviewView'
import { ExportView } from './views/ExportView'
import { SettingsView } from './views/SettingsView'
import { fmt } from '@shared/scoring'
import { AskHost, ask, notice } from './components/Ask'

interface Toast {
  id: number
  msg: string
  kind: 'ok' | 'feil'
}

export function App() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const onToast = useCallback((msg: string, kind: 'ok' | 'feil') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, msg, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'feil' ? 9000 : 4000)
  }, [])
  return (
    <AppProvider onToast={onToast}>
      <Shell />
      <AskHost />
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
            {t.msg}
          </div>
        ))}
      </div>
    </AppProvider>
  )
}

const NAV: { view: View; label: string; hint: string }[] = [
  { view: 'kilder', label: '1. Emne og pensum', hint: 'Emnebeskrivelse og pensum som lenker eller filer' },
  { view: 'bestilling', label: '2. Bestilling', hint: 'Hva slags oppgaver Copilot skal lage' },
  { view: 'oppgaver', label: '3. Oppgaver', hint: 'Se over og rediger oppgavene' },
  { view: 'kontroll', label: '4. Kvalitetskontroll', hint: 'La Copilot kontrollere oppgavesettet' },
  { view: 'eksport', label: '5. Eksport', hint: 'WISEflow, Canvas og Word' }
]

function Shell() {
  const app = useApp()
  const { project, view, setView } = app
  const issues = lintProject(project)
  const errors = issues.filter((i) => i.level === 'feil').length

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement)?.closest('input, textarea, [contenteditable="true"], select')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save(false)
      } else if (!inField && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) app.redo()
        else app.undo()
      } else if (!inField && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        app.redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    const name = app.path ? app.path.split(/[\\/]/).pop() : 'ikke lagret'
    document.title = `${project.title || 'Prøve'} (${name}${app.saved || !app.path ? '' : ', endret'}) – Oppgaveverksted`
  }, [project.title, app.path, app.saved])

  async function save(asNew: boolean): Promise<boolean> {
    try {
      const path = await window.api.saveProject(asNew ? null : app.path, serializeProject(project), project.title)
      if (path) {
        app.setPath(path)
        app.markSaved()
        app.toast(`Lagret: ${path}`)
        return true
      }
    } catch (e) {
      app.toast(`Kunne ikke lagre: ${(e as Error).message}`, 'feil')
    }
    return false
  }

  /** Before the open quiz is replaced: offer to save it if it has changes that are not in a file */
  async function mayLeave(): Promise<boolean> {
    const empty = !project.tasks.length && !project.sources.length
    if (empty || app.saved) return true
    const choice = await ask({
      title: 'Lagre prøven først?',
      message: app.path
        ? 'Prøven som er åpen, har endringer som ikke er lagret i fila.'
        : 'Prøven som er åpen, er ikke lagret i en fil. Den ligger bare i autolagringen, som blir erstattet.',
      buttons: [
        { value: 'save', label: 'Lagre først', primary: true },
        { value: 'go', label: 'Fortsett uten å lagre' },
        { value: 'cancel', label: 'Avbryt' }
      ],
      cancel: 'cancel'
    })
    if (choice === 'save') return save(false)
    return choice === 'go'
  }

  async function open() {
    try {
      const f = await window.api.openProject()
      if (!f) return
      const l = loadText(f.content)
      if (l.kind === 'project') {
        if (!(await mayLeave())) return
        app.replace(l.project, f.path)
        setView(l.project.tasks.length ? 'oppgaver' : 'kilder')
        app.toast(`Åpnet ${f.name}`)
      } else {
        const tasks = withFreshIds(l.result.tasks)
        let add = false
        if (project.tasks.length > 0) {
          const choice = await ask({
            title: 'Oppgaver fra WISEflow',
            message: `Fila er en eksport fra WISEflow med ${tasks.length} oppgave${tasks.length === 1 ? '' : 'r'}. Hvor vil du ha dem?`,
            buttons: [
              { value: 'add', label: 'Legg dem til i prøven som er åpen', primary: true },
              { value: 'new', label: 'Åpne dem som en ny prøve' },
              { value: 'cancel', label: 'Avbryt' }
            ],
            cancel: 'cancel'
          })
          if (choice === 'cancel') return
          add = choice === 'add'
          if (!add && !(await mayLeave())) return
        }
        if (add) {
          app.update((d) => {
            d.tasks.push(...tasks)
          })
        } else {
          const p = emptyProject()
          p.title = f.name.replace(/\.json$/i, '')
          p.tasks = tasks
          app.replace(p, null)
        }
        app.select(tasks[0]?.id ?? null)
        setView('oppgaver')
        app.toast(`Hentet ${tasks.length} oppgaver fra WISEflow.`)
        if (l.result.warnings.length) await notice('Merk ved import fra WISEflow', 'Oppgavene er hentet. Dette bør du vite:', l.result.warnings)
      }
    } catch (e) {
      app.toast((e as Error).message, 'feil')
    }
  }

  async function newProject() {
    if (!(await mayLeave())) return
    app.replace(emptyProject(), null)
    setView('kilder')
  }

  return (
    <div className={`shell${app.settings.usn ? ' theme-usn' : ''}`}>
      <header className="topbar">
        <div className="brand">Oppgaveverksted</div>
        <button className="project-title" title="Endre navnet under «Emne og pensum»" onClick={() => setView('kilder')}>
          {project.title || 'Uten navn'}
        </button>
        <div className="topbar-actions">
          <button onClick={newProject}>Ny</button>
          <button onClick={open} title="Åpne en prøve eller en JSON-eksport fra WISEflow">
            Åpne
          </button>
          <button onClick={() => save(false)} title="Ctrl+S">
            Lagre
          </button>
          <button onClick={() => save(true)}>Lagre som</button>
          <span className="sep" />
          <button onClick={app.undo} disabled={!app.canUndo} title="Ctrl+Z">
            Angre
          </button>
          <button onClick={app.redo} disabled={!app.canRedo} title="Ctrl+Y">
            Gjør om
          </button>
          <span className="sep" />
          <button className={view === 'innstillinger' ? 'active' : ''} onClick={() => setView('innstillinger')}>
            Innstillinger
          </button>
        </div>
      </header>
      <div className="body">
        <nav className="sidenav">
          {NAV.map((n) => (
            <button key={n.view} className={view === n.view ? 'active' : ''} onClick={() => setView(n.view)} title={n.hint}>
              <span>{n.label}</span>
              {n.view === 'kilder' && <small>{project.sources.length} kilder</small>}
              {n.view === 'oppgaver' && (
                <small>
                  {project.tasks.length} oppgaver, {fmt(projectPoints(project))} poeng
                </small>
              )}
              {n.view === 'kontroll' && project.review && <small>Kontrollert</small>}
              {n.view === 'eksport' && errors > 0 && <small className="bad">{errors} feil å rette</small>}
            </button>
          ))}
          <div className="nav-foot">All bruk av KI går gjennom Copilot. Programmet kontakter ingen KI-tjeneste selv.</div>
        </nav>
        <main className="main">
          {view === 'kilder' && <SourcesView />}
          {view === 'bestilling' && <OrderView />}
          {view === 'oppgaver' && <TasksView />}
          {view === 'kontroll' && <ReviewView />}
          {view === 'eksport' && <ExportView />}
          {view === 'innstillinger' && <SettingsView />}
        </main>
      </div>
    </div>
  )
}
