// Runs resources/copilot-auto.ps1, which drives the Copilot app through
// Windows UI Automation: new chat, Think deeper, attach files, send, wait,
// copy the reply. All AI work still happens in the lecturer's own Copilot.
import { app, BrowserWindow } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CopilotEvent, CopilotJob, CopilotRunResult } from '../shared/api'
import { closeBanner, setBannerStep, showBanner } from './copilotBanner'

let current: ChildProcess | null = null

function scriptPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'copilot-auto.ps1') : join(app.getAppPath(), 'resources', 'copilot-auto.ps1')
}

function hwndOf(win: BrowserWindow | null): number {
  if (!win) return 0
  const b = win.getNativeWindowHandle()
  return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0)
}

export function cancelCopilot(): void {
  if (current && !current.killed) current.kill()
  current = null
  closeBanner()
}

export async function runCopilot(job: CopilotJob, win: BrowserWindow | null, onEvent: (e: CopilotEvent) => void): Promise<CopilotRunResult> {
  if (process.platform !== 'win32') return { ok: false, code: 'platform', error: 'Automatisk kjøring virker bare i Windows.' }
  cancelCopilot()
  const file = join(tmpdir(), `oppgaveverksted-${randomUUID()}.json`)
  await writeFile(file, JSON.stringify({ ...job, returnHwnd: hwndOf(win) }), 'utf8')
  return new Promise<CopilotRunResult>((resolve) => {
    let result: CopilotRunResult | null = null
    let buf = ''
    let stderr = ''
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-WindowStyle', 'Hidden', '-File', scriptPath(), '-JobFile', file], {
      windowsHide: true
    })
    current = p
    let stepText = ''
    showBanner(() => cancelCopilot())
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (chunk: string) => {
      buf += chunk
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/^\uFEFF/, '').trim()
        buf = buf.slice(i + 1)
        if (!line.startsWith('{')) continue
        try {
          const ev = JSON.parse(line) as { event: string; text?: string; code?: string }
          if (ev.event === 'result') result = { ok: true, text: Buffer.from(ev.text ?? '', 'base64').toString('utf8') }
          else if (ev.event === 'error') result = { ok: false, code: ev.code ?? 'error', error: ev.text ?? 'Ukjent feil' }
          else {
            const e = ev as CopilotEvent
            if (e.event === 'step') setBannerStep((stepText = e.text))
            if (e.event === 'tick') setBannerStep(`${stepText} (${Math.floor(e.seconds / 60)}:${String(e.seconds % 60).padStart(2, '0')})`)
            onEvent(e)
          }
        } catch {
          /* not one of our lines */
        }
      }
    })
    p.stderr.setEncoding('utf8')
    p.stderr.on('data', (c: string) => (stderr += c))
    p.on('error', (err) => {
      result = { ok: false, code: 'spawn', error: `Fikk ikke startet PowerShell: ${err.message}` }
    })
    p.on('close', () => {
      if (current === p) {
        current = null
        closeBanner()
      }
      void unlink(file).catch(() => undefined)
      if (result) resolve(result)
      else if (p.killed) resolve({ ok: false, code: 'cancelled', error: 'Avbrutt.' })
      else resolve({ ok: false, code: 'crash', error: stderr.trim().split('\n').slice(0, 3).join(' ') || 'Automatikken stoppet uten svar.' })
    })
  })
}
