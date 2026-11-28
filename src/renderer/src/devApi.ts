// Stand-in for the Electron bridge, so the window can be tried in an
// ordinary browser during development (npm run dev:web). Never used in the app.
import type { Api, CopilotEvent } from '@shared/api'
import { defaultSettings } from '@shared/settings'

let clip = ''
const listeners = new Set<(e: CopilotEvent) => void>()
const api: Api = {
  copilotAutoAvailable: async () => true,
  runCopilot: async (job) => {
    const fileCount = job.messages.reduce((n, m) => n + m.attachments.length, 0)
    const steps: [string, string][] = [
      ['start', 'Finner Copilot'],
      ['newchat', 'Starter en ny samtale'],
      ['model', 'Velger Think deeper'],
      ['attach', `Legger ved ${fileCount} filer`],
      ['send', 'Sender meldingen'],
      ['wait', 'Copilot tenker og skriver'],
      ['read', 'Henter svaret']
    ]
    for (const [id, text] of steps) {
      if ((id === 'newchat' && !job.newChat) || (id === 'attach' && !fileCount)) continue
      listeners.forEach((l) => l({ event: 'step', id: id as never, text }))
      await new Promise((r) => setTimeout(r, id === 'wait' ? 2500 : 500))
    }
    const reply = (window as unknown as { __autoReply?: string }).__autoReply
    return reply ? { ok: true, text: reply } : { ok: false, code: 'dev', error: 'Ingen testsvar satt (window.__autoReply).' }
  },
  cancelCopilot: async () => undefined,
  onCopilotEvent: (cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  getSettings: async () => ({ ...defaultSettings(), ...JSON.parse(localStorage.getItem('settings') || '{}') }),
  setSettings: async (s) => localStorage.setItem('settings', JSON.stringify(s)),
  openProject: async () => null,
  saveProject: async (path) => path ?? 'C:\\Users\\deg\\Documents\\prove.oppgaver.json',
  readAutosave: async () => localStorage.getItem('autosave'),
  writeAutosave: async (c) => localStorage.setItem('autosave', c),
  saveFile: async (name, _f, _e, data) => {
    const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data)])
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    return name
  },
  pickSourceFiles: async () => ['C:\\Users\\deg\\Documents\\pensum-kapittel-3.pdf'],
  readSourceFile: async (p) => `Eksempeltekst fra ${p}.\n\nVann består av hydrogen og oksygen. Det fryser ved 0 °C.`,
  fetchUrl: async (url) => ({ title: 'Emnebeskrivelse (eksempel)', text: 'Læringsutbytte: Kandidaten kan gjøre rede for vannets egenskaper.', url }),
  pickImage: async () => {
    const c = document.createElement('canvas')
    c.width = 600
    c.height = 400
    const g = c.getContext('2d')!
    g.fillStyle = '#eef3f8'
    g.fillRect(0, 0, 600, 400)
    g.strokeStyle = '#7a8aa0'
    for (let x = 0; x < 600; x += 50) g.strokeRect(x, 0, 50, 400)
    g.fillStyle = '#333'
    g.font = '20px sans-serif'
    g.fillText('Eksempelbilde', 220, 200)
    return { dataUrl: c.toDataURL('image/png'), name: 'eksempel.png' }
  },
  readClipboard: async () => clip,
  writeClipboard: async (t) => {
    clip = t
    try {
      await navigator.clipboard.writeText(t)
    } catch {
      /* not allowed in this context */
    }
  },
  openCopilot: async () => undefined,
  showInFolder: async () => undefined,
  openExternal: async (u) => void window.open(u),
  searchUsnCourses: async (q, year, semester) =>
    [
      { code: 'PB1030', version: '1', year, semester, name: 'Geologi og geoteknikk', credits: '5', faculty: 'Fakultet for teknologi, naturvitenskap og maritime fag' },
      { code: 'PB1031', version: '1', year, semester, name: 'Geoteknikk videregående', credits: '5', faculty: 'Fakultet for teknologi, naturvitenskap og maritime fag' }
    ].filter((c) => !q.trim() || c.code.toLowerCase().includes(q.trim().toLowerCase()) || c.name.toLowerCase().includes(q.trim().toLowerCase())),
  newestUsnPlan: async () => null,
  appInfo: async () => ({ version: 'dev', platform: 'web', userData: '(nettleser)' })
}
;(window as unknown as { api: Api }).api = api
;(window as unknown as { __setClipboard: (t: string) => void }).__setClipboard = (t: string) => {
  clip = t
}
