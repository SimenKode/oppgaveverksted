import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { produce, type Draft } from 'immer'
import type { Project } from '@shared/model'
import { emptyProject } from '@shared/model'
import { defaultSettings, type Settings } from '@shared/settings'
import { loadText, serializeProject } from '@shared/projectIo'

export type View = 'kilder' | 'bestilling' | 'oppgaver' | 'kontroll' | 'eksport' | 'innstillinger'

interface Ctx {
  project: Project
  /** Change the project. The recipe mutates a draft (immer). */
  update: (recipe: (d: Draft<Project>) => void) => void
  replace: (p: Project, path?: string | null) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  path: string | null
  setPath: (p: string | null) => void
  saved: boolean
  markSaved: () => void
  settings: Settings
  setSettings: (s: Settings) => void
  view: View
  setView: (v: View) => void
  selectedTaskId: string | null
  select: (id: string | null) => void
  toast: (msg: string, kind?: 'ok' | 'feil') => void
}

const C = createContext<Ctx | null>(null)

export function useApp(): Ctx {
  const c = useContext(C)
  if (!c) throw new Error('useApp outside provider')
  return c
}

const HISTORY = 60

export function AppProvider({ children, onToast }: { children: ReactNode; onToast: (m: string, k: 'ok' | 'feil') => void }) {
  const [project, setProject] = useState<Project>(emptyProject)
  const [past, setPast] = useState<Project[]>([])
  const [future, setFuture] = useState<Project[]>([])
  const [path, setPath] = useState<string | null>(null)
  const [savedVersion, setSavedVersion] = useState<Project | null>(null)
  const [settings, setSettingsState] = useState<Settings>(defaultSettings)
  const [view, setView] = useState<View>('kilder')
  const [selectedTaskId, select] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const lastPush = useRef(0)

  // Load settings and the autosaved project at start
  useEffect(() => {
    void (async () => {
      setSettingsState(await window.api.getSettings())
      const auto = await window.api.readAutosave()
      if (auto) {
        try {
          const l = loadText(auto)
          if (l.kind === 'project') {
            const meta = JSON.parse(auto) as { __path?: string; __saved?: boolean }
            setProject(l.project)
            setPath(meta.__path ?? null)
            // The autosave remembers whether the quiz matched its file
            if (meta.__path && meta.__saved) setSavedVersion(l.project)
            if (l.project.tasks.length) setView('oppgaver')
          }
        } catch {
          /* ignore a broken autosave */
        }
      }
      setLoaded(true)
    })()
  }, [])

  // Autosave (debounced) so nothing is lost if the window closes
  useEffect(() => {
    if (!loaded) return
    const t = setTimeout(() => {
      const text = serializeProject(project)
      void window.api.writeAutosave(text.replace(/^\{/, `{"__path":${JSON.stringify(path)},"__saved":${savedVersion === project},`))
    }, 700)
    return () => clearTimeout(t)
  }, [project, path, loaded, savedVersion])

  const update = useCallback((recipe: (d: Draft<Project>) => void) => {
    setProject((cur) => {
      const next = produce(cur, recipe)
      if (next !== cur) {
        const now = Date.now()
        if (now - lastPush.current > 800) {
          setPast((p) => [...p.slice(-HISTORY + 1), cur])
          setFuture([])
        }
        lastPush.current = now
      }
      return next
    })
  }, [])

  const replace = useCallback((p: Project, newPath: string | null = null) => {
    setProject((cur) => {
      setPast((h) => [...h.slice(-HISTORY + 1), cur])
      return p
    })
    setFuture([])
    setPath(newPath)
    setSavedVersion(newPath ? p : null)
    select(p.tasks[0]?.id ?? null)
  }, [])

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p
      const prev = p[p.length - 1]
      setProject((cur) => {
        setFuture((f) => [cur, ...f])
        return prev
      })
      lastPush.current = 0
      return p.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f
      const next = f[0]
      setProject((cur) => {
        setPast((p) => [...p, cur])
        return next
      })
      lastPush.current = 0
      return f.slice(1)
    })
  }, [])

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s)
    void window.api.setSettings(s)
  }, [])

  const value = useMemo<Ctx>(
    () => ({
      project,
      update,
      replace,
      undo,
      redo,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      path,
      setPath,
      saved: savedVersion === project,
      markSaved: () => setSavedVersion(project),
      settings,
      setSettings,
      view,
      setView,
      selectedTaskId,
      select,
      toast: (m, k = 'ok') => onToast(m, k)
    }),
    [project, update, replace, undo, redo, past.length, future.length, path, savedVersion, settings, setSettings, view, selectedTaskId, onToast]
  )

  if (!loaded) return <div className="loading">Starter</div>
  return <C.Provider value={value}>{children}</C.Provider>
}
