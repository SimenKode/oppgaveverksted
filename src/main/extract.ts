// Text extraction from source files (runs in the main process, Node).
// PDF: pdfjs-dist. DOCX: mammoth. PPTX: slide XML read with fflate.
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { decodeEntities, htmlToText } from '../shared/html'

export const SUPPORTED_EXTENSIONS = ['pdf', 'docx', 'pptx', 'txt', 'md', 'html', 'htm']

export async function extractPdf(data: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true
  })
  const doc = await task.promise
  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    let line = ''
    const lines: string[] = []
    let lastY: number | null = null
    for (const item of content.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>) {
      if (typeof item.str !== 'string') continue
      const y = item.transform ? item.transform[5] : null
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line) {
        lines.push(line)
        line = ''
      }
      line += item.str
      if (item.hasEOL) {
        lines.push(line)
        line = ''
      }
      lastY = y
    }
    if (line) lines.push(line)
    pages.push(`[Side ${i}]\n` + lines.map((l) => l.trimEnd()).join('\n'))
    page.cleanup()
  }
  await task.destroy()
  return tidy(pages.join('\n\n'))
}

export async function extractDocx(data: Uint8Array): Promise<string> {
  const mammoth = await import('mammoth')
  const res = await mammoth.extractRawText({ buffer: Buffer.from(data) })
  return tidy(res.value)
}

export function extractPptx(data: Uint8Array): string {
  const files = unzipSync(data, { filter: (f) => /^ppt\/(slides|notesSlides)\/\w+\.xml$/.test(f.name) })
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0)
  const slides = Object.keys(files)
    .filter((f) => f.startsWith('ppt/slides/'))
    .sort((a, b) => num(a) - num(b))
  const out: string[] = []
  for (const f of slides) {
    const n = num(f)
    const text = drawingText(strFromU8(files[f]))
    const notesFile = `ppt/notesSlides/notesSlide${n}.xml`
    const notes = files[notesFile] ? drawingText(strFromU8(files[notesFile])) : ''
    out.push(`[Lysbilde ${n}]\n${text}${notes ? `\nNotater: ${notes}` : ''}`)
  }
  return tidy(out.join('\n\n'))
}

function drawingText(xml: string): string {
  return xml
    .split(/<\/a:p>/)
    .map((p) => decodeEntities([...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')))
    .filter((l) => l.trim())
    .join('\n')
}

function tidy(s: string): string {
  return s
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function extractFile(path: string): Promise<string> {
  const ext = extname(path).slice(1).toLowerCase()
  const data = new Uint8Array(await readFile(path))
  switch (ext) {
    case 'pdf':
      return extractPdf(data)
    case 'docx':
      return extractDocx(data)
    case 'pptx':
      return extractPptx(data)
    case 'html':
    case 'htm':
      return htmlToText(new TextDecoder().decode(data))
    case 'txt':
    case 'md':
      return tidy(new TextDecoder().decode(data))
    default:
      throw new Error(`Filtypen .${ext} støttes ikke. Bruk PDF, Word (.docx), PowerPoint (.pptx) eller tekst.`)
  }
}
