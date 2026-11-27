// A small notice at the top of the screen while the program drives Copilot:
// the lecturer must leave mouse and keyboard alone, because keystrokes go to
// whichever window has focus. The notice never takes focus itself (clicking
// its cancel button does not move focus away from Copilot either).
import { BrowserWindow, screen } from 'electron'

let banner: BrowserWindow | null = null
let cancelHandler: (() => void) | null = null

const WIDTH = 620

const PAGE = `<!doctype html><html lang="nb"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  html, body { margin: 0; background: transparent; overflow: hidden; }
  body { font: 15px/1.35 "Segoe UI", system-ui, sans-serif; color: #fff; user-select: none; }
  .box { margin: 0; padding: 12px 16px; background: #8a1c1c; border: 2px solid #fff;
         border-radius: 0 0 12px 12px; display: flex; gap: 14px; align-items: center; box-sizing: border-box; }
  .icon { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #fff; color: #8a1c1c;
          font-weight: 700; font-size: 22px; display: flex; align-items: center; justify-content: center; }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  strong { display: block; font-size: 17px; }
  .step { opacity: .92; }
  a { flex: none; color: #8a1c1c; background: #fff; border-radius: 6px; padding: 7px 14px;
      text-decoration: none; font-weight: 600; }
</style></head><body><div class="box" id="box">
  <div class="icon" aria-hidden="true">!</div>
  <div class="text"><strong>Ikke bruk mus og tastatur nå</strong>
  Oppgaveverksted styrer Copilot. La Copilot ligge foran til svaret er hentet.
  <div class="step" id="step"></div></div>
  <a href="https://avbryt.invalid/">Avbryt</a>
</div></body></html>`

async function fit(): Promise<void> {
  if (!banner || banner.isDestroyed()) return
  const h = Number(await banner.webContents.executeJavaScript('document.getElementById("box").offsetHeight').catch(() => 90))
  if (!banner || banner.isDestroyed()) return
  const area = screen.getPrimaryDisplay().workArea
  banner.setBounds({ x: Math.round(area.x + (area.width - WIDTH) / 2), y: area.y, width: WIDTH, height: Math.max(60, Math.ceil(h)) })
}

export function showBanner(onCancel: () => void): void {
  cancelHandler = onCancel
  if (banner && !banner.isDestroyed()) return
  const area = screen.getPrimaryDisplay().workArea
  banner = new BrowserWindow({
    x: Math.round(area.x + (area.width - WIDTH) / 2),
    y: area.y,
    width: WIDTH,
    height: 90,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true }
  })
  banner.setAlwaysOnTop(true, 'screen-saver')
  banner.webContents.on('will-navigate', (e) => {
    e.preventDefault()
    cancelHandler?.()
  })
  banner.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  banner.webContents.once('did-finish-load', () => {
    void fit().then(() => banner?.showInactive())
  })
  void banner.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE))
}

export function setBannerStep(text: string): void {
  if (!banner || banner.isDestroyed()) return
  void banner.webContents
    .executeJavaScript(`document.getElementById("step").textContent = ${JSON.stringify(text)}`)
    .then(() => fit())
    .catch(() => undefined)
}

export function closeBanner(): void {
  cancelHandler = null
  if (banner && !banner.isDestroyed()) banner.destroy()
  banner = null
}
