// Main process. Nothing here needs administrator rights: settings and the
// autosave live in the user's own app-data folder, files are only written
// where the lecturer chooses, and Copilot is opened through its URI.
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { spawn } from 'node:child_process'
import { extractFile, SUPPORTED_EXTENSIONS } from './extract'
import { fetchUrl } from './fetch'
import { cancelCopilot, runCopilot } from './copilotAuto'
import { newestUsnPlan, searchUsnCourses } from './usn'
import type { UsnSemester } from '../shared/usn'
import type { CopilotJob } from '../shared/api'
import { defaultSettings, normalizeSettings, type Settings } from '../shared/settings'

const userDir = () => app.getPath('userData')
const settingsFile = () => join(userDir(), 'innstillinger.json')
const autosaveFile = () => join(userDir(), 'autolagring.oppgaver.json')

let win: BrowserWindow | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'Oppgaveverksted',
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      // The window watches the clipboard for Copilot's reply while it sits
      // behind Copilot; Chromium would otherwise slow its timers to once a minute.
      backgroundThrottling: false
    }
  })
  win.webContents.session.setSpellCheckerLanguages(['nb', 'nn', 'en-US'].filter((l) => win!.webContents.session.availableSpellCheckerLanguages.includes(l)))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost')) e.preventDefault()
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

function toBuffer(data: Uint8Array | string): Buffer {
  return typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data)
}

function registerIpc(): void {
  ipcMain.handle('settings:get', async () => normalizeSettings(await readJson<Settings>(settingsFile())) ?? defaultSettings())
  ipcMain.handle('settings:set', async (_e, s: Settings) => {
    await mkdir(userDir(), { recursive: true })
    await writeFile(settingsFile(), JSON.stringify(normalizeSettings(s), null, 2), 'utf8')
  })

  ipcMain.handle('project:open', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Åpne prøve eller WISEflow-eksport',
      properties: ['openFile'],
      filters: [
        { name: 'Prøve eller WISEflow-eksport', extensions: ['json'] },
        { name: 'Alle filer', extensions: ['*'] }
      ]
    })
    if (res.canceled || !res.filePaths[0]) return null
    const path = res.filePaths[0]
    return { path, name: basename(path), content: await readFile(path, 'utf8') }
  })

  ipcMain.handle('project:save', async (_e, path: string | null, content: string, suggested: string) => {
    let target = path
    if (!target) {
      const res = await dialog.showSaveDialog(win!, {
        title: 'Lagre prøve',
        defaultPath: join(app.getPath('documents'), `${safeName(suggested)}.oppgaver.json`),
        filters: [{ name: 'Prøve (Oppgaveverksted)', extensions: ['json'] }]
      })
      if (res.canceled || !res.filePath) return null
      target = res.filePath
    }
    await writeFile(target, content, 'utf8')
    return target
  })

  ipcMain.handle('autosave:read', async () => {
    try {
      return await readFile(autosaveFile(), 'utf8')
    } catch {
      return null
    }
  })
  ipcMain.handle('autosave:write', async (_e, content: string) => {
    await mkdir(userDir(), { recursive: true })
    await writeFile(autosaveFile(), content, 'utf8')
  })

  ipcMain.handle(
    'file:save',
    async (_e, suggested: string, filterName: string, extensions: string[], data: Uint8Array | string) => {
      const res = await dialog.showSaveDialog(win!, {
        title: 'Lagre eksport',
        defaultPath: join(app.getPath('documents'), suggested),
        filters: [{ name: filterName, extensions }]
      })
      if (res.canceled || !res.filePath) return null
      await writeFile(res.filePath, toBuffer(data))
      return res.filePath
    }
  )

  ipcMain.handle('sources:pick', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Legg til filer',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'PDF, Word, PowerPoint, tekst', extensions: SUPPORTED_EXTENSIONS },
        { name: 'Alle filer', extensions: ['*'] }
      ]
    })
    return res.canceled ? [] : res.filePaths
  })
  ipcMain.handle('sources:read', async (_e, path: string) => extractFile(path))
  ipcMain.handle('sources:fetch', async (_e, url: string) => fetchUrl(url))

  ipcMain.handle('image:pick', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Velg bilde',
      properties: ['openFile'],
      filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'gif'] }]
    })
    const path = res.filePaths[0]
    if (res.canceled || !path) return null
    const ext = path.toLowerCase().split('.').pop()
    const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : 'image/jpeg'
    const data = await readFile(path)
    return { dataUrl: `data:${mime};base64,${data.toString('base64')}`, name: basename(path) }
  })

  ipcMain.handle('clipboard:read', () => clipboard.readText())
  ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(text))

  ipcMain.handle('copilot:open', async (_e, uri: string) => {
    const u = String(uri || '').trim()
    // Only Copilot's own URI scheme, Microsoft web addresses or the lecturer's own https address
    if (!/^(ms-copilot:|https:\/\/)/i.test(u)) throw new Error('Adressen til Copilot må begynne med ms-copilot: eller https://')
    try {
      await shell.openExternal(u)
    } catch (err) {
      // Some Windows builds refuse ms-copilot: ("Access is denied"). Start the
      // Copilot app through its app id instead, as the Start menu does.
      if (process.platform !== 'win32' || !u.toLowerCase().startsWith('ms-copilot:')) throw err
      await new Promise<void>((resolve, reject) => {
        const p = spawn('explorer.exe', ['shell:AppsFolder\\Microsoft.Copilot_8wekyb3d8bbwe!App'], { detached: true, stdio: 'ignore' })
        p.on('error', reject)
        p.unref()
        resolve()
      })
    }
  })
  ipcMain.handle('usn:search', (_e, q: string, year: number, semester: UsnSemester) => searchUsnCourses(String(q ?? ''), Number(year), semester === 'VÅR' ? 'VÅR' : 'HØST'))
  ipcMain.handle('usn:newest', (_e, id: string) => newestUsnPlan(String(id ?? '')))
  ipcMain.handle('copilot:autoAvailable', () => process.platform === 'win32')
  ipcMain.handle('copilot:run', (e, job: CopilotJob) =>
    runCopilot(job, win, (ev) => {
      if (!e.sender.isDestroyed()) e.sender.send('copilot:event', ev)
    })
  )
  ipcMain.handle('copilot:cancel', () => cancelCopilot())
  ipcMain.handle('shell:show', (_e, path: string) => shell.showItemInFolder(path))
  ipcMain.handle('shell:external', async (_e, url: string) => {
    if (/^https:\/\//i.test(url)) await shell.openExternal(url)
  })
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, userData: userDir() }))
}

function safeName(s: string): string {
  return (s || 'prove').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'prove'
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
