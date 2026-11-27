// Reading a web page for source material. Pages such as study plans are
// often built by JavaScript, so the page is loaded in a hidden, sandboxed
// window and its visible text is read once it stops changing.
import { app, BrowserWindow, net, session } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractDocx, extractPdf, extractPptx } from './extract'
import type { FetchedPage } from '../shared/api'
import { parsePlan, planId } from '../shared/usn'
import { readUsnPlan } from './usn'

const PARTITION = 'sources'

function hardenSession(): void {
  const ses = session.fromPartition(PARTITION)
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.on('will-download', (e) => e.preventDefault())
}

let hardened = false

export async function fetchUrl(raw: string): Promise<FetchedPage> {
  const url = new URL(raw.trim())
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Bare nettadresser som begynner med https:// kan leses.')
  if (!hardened) {
    hardenSession()
    hardened = true
  }

  // A USN course plan: read it from the API the page itself uses (faster and
  // more reliable than rendering the page). Fall back to the page.
  const usn = url.hostname.endsWith('usn.no') ? parsePlan(raw) : null
  if (usn) {
    // null: no such plan; undefined: the API could not be reached
    const plan = await readUsnPlan(planId(usn)).catch(() => undefined)
    if (plan === null) throw new Error(`USN har ingen emneplan for ${planId(usn).replace(/_/g, ' ')}. Sjekk emnekode, år og semester.`)
    if (plan) return { title: plan.title, text: plan.text, url: url.toString() }
  }

  // Documents linked directly (PDF, Word, PowerPoint) are downloaded and read.
  const lower = url.pathname.toLowerCase()
  const head = await net.fetch(url.toString(), { method: 'GET', redirect: 'follow' }).catch((e: Error) => {
    throw new Error(`Fikk ikke kontakt med siden: ${e.message}`)
  })
  const type = head.headers.get('content-type') ?? ''
  const kind =
    type.includes('application/pdf') || lower.endsWith('.pdf')
      ? 'pdf'
      : type.includes('wordprocessingml') || lower.endsWith('.docx')
        ? 'docx'
        : type.includes('presentationml') || lower.endsWith('.pptx')
          ? 'pptx'
          : null
  if (kind) {
    if (!head.ok) throw new Error(`Siden svarte med feilkode ${head.status}.`)
    const data = new Uint8Array(await head.arrayBuffer())
    const name = safeFileName(decodeURIComponent(url.pathname.split('/').pop() || `dokument.${kind}`), kind)
    // Keep a copy so the lecturer can attach the file itself in Copilot
    const dir = join(app.getPath('userData'), 'kilder')
    await mkdir(dir, { recursive: true })
    const file = join(dir, name)
    await writeFile(file, data)
    const text = kind === 'pdf' ? await extractPdf(data) : kind === 'docx' ? await extractDocx(data) : extractPptx(data)
    return { title: name, text, url: url.toString(), file }
  }
  if (!head.ok) throw new Error(`Siden svarte med feilkode ${head.status}.`)
  await head.body?.cancel().catch(() => undefined)
  return renderPage(url.toString())
}

function safeFileName(name: string, ext: string): string {
  const base = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'dokument'
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`
}

/**
 * Visible text of the page, including content inside web components
 * (shadow DOM), which innerText does not see. Study-plan pages use them.
 */
const DEEP_TEXT = `(() => {
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','SVG','TEMPLATE','IFRAME','BUTTON'])
  const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|TR|TABLE|SECTION|ARTICLE|HEADER|FOOTER|NAV|BR|DT|DD|DL|BLOCKQUOTE|PRE|MAIN|ASIDE|FIGURE|FIGCAPTION)$/
  const walk = (root) => {
    let out = ''
    for (const n of root.childNodes) {
      if (n.nodeType === 3) out += n.textContent.replace(/\\s+/g, ' ')
      else if (n.nodeType === 1) {
        const el = n
        if (SKIP.has(el.tagName)) continue
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden') continue
        const block = BLOCK.test(el.tagName) || ['block', 'flex', 'grid', 'list-item', 'table-row'].includes(cs.display)
        if (block) out += '\\n'
        if (el.tagName === 'TD' || el.tagName === 'TH') out += '\\t'
        if (el.shadowRoot) out += walk(el.shadowRoot)
        out += walk(el)
        if (block) out += '\\n'
      }
    }
    return out
  }
  return document.body ? walk(document.body) : ''
})()`

async function renderPage(url: string): Promise<FetchedPage> {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
      partition: PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: true,
      images: false,
      webgl: false
    }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.setAudioMuted(true)
  try {
    await Promise.race([
      win.loadURL(url),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Siden brukte for lang tid på å laste.')), 30000))
    ])
    // Wait until the text stops growing (single-page apps fill in later)
    let last = -1
    let stable = 0
    let text = ''
    for (let i = 0; i < 40 && stable < 3; i++) {
      await new Promise((r) => setTimeout(r, 500))
      text = String(await win.webContents.executeJavaScript(DEEP_TEXT, true))
      if (text.length === last && text.length > 0) stable++
      else stable = 0
      last = text.length
    }
    const title = String(await win.webContents.executeJavaScript('document.title', true))
    const clean = text
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (!clean) throw new Error('Fant ingen tekst på siden. Krever den innlogging? Lagre den som PDF og legg til fila i stedet.')
    return { title: title || url, text: clean, url: win.webContents.getURL() }
  } finally {
    win.destroy()
  }
}
