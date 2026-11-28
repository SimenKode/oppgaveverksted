// Word document for external review ("ekstern kontroll"). With answers it is
// the reviewer's copy (correct options, scoring, answer key); without answers
// it shows only what the candidate sees.

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import type { ClassificationPart, ImageLabelPart, ImageRef, McqPart, Part, Project, Task } from '../model'
import { TYPE_LABELS, clozeSlots, labelPool, mcqStimulus, projectPoints, taskPoints } from '../model'
import { decodeEntities, escapeHtml, flattenFeatures, htmlToText, looksLikeHtml, toHtml } from '../html'
import { describeScoring, fmt } from '../scoring'
import { decodeDataUrl, imageSize } from './dataurl'

export interface DocxOptions {
  withAnswers: boolean
  now?: Date
}

type Block = Paragraph | Table

/** 15 cm at 96 dpi */
const MAX_IMAGE_PX = Math.round((15 / 2.54) * 96)

interface RunStyle {
  bold?: boolean
  italics?: boolean
  underline?: { type?: 'single' }
  subScript?: boolean
  superScript?: boolean
  color?: string
}

function imageBlock(src: string, alt: string, width?: number, height?: number): Paragraph {
  const img = decodeDataUrl(src)
  if (!img || img.ext === 'svg' || img.ext === 'webp') {
    const label = alt ? `[bilde: ${alt}]` : src.startsWith('http') ? `[bilde: ${src}]` : '[bilde]'
    return new Paragraph({ children: [new TextRun({ text: label, italics: true })] })
  }
  const size = imageSize(img)
  let w = width && width > 0 ? width : size?.width ?? 400
  let h = height && height > 0 ? height : size?.height ?? 300
  if (size && (!width || !height)) {
    w = size.width
    h = size.height
  }
  if (w > MAX_IMAGE_PX) {
    h = Math.round((h * MAX_IMAGE_PX) / w)
    w = MAX_IMAGE_PX
  }
  return new Paragraph({
    children: [
      new ImageRun({
        type: img.ext as 'png' | 'jpg' | 'gif' | 'bmp',
        data: img.bytes,
        transformation: { width: Math.max(1, w), height: Math.max(1, h) },
        altText: alt ? { name: alt, description: alt, title: alt } : undefined
      })
    ]
  })
}

function refImage(img: ImageRef | null): Block[] {
  if (!img) return []
  return [imageBlock(img.src, img.alt, img.width, img.height)]
}

/** Simple HTML (p, br, b/strong, i/em, u, sub, sup, ul/ol/li, img, table) → paragraphs */
export function htmlToBlocks(html: string): Block[] {
  const src = flattenFeatures(toHtml(html))
  if (!src) return []
  const blocks: Block[] = []
  let runs: TextRun[] = []
  const style: RunStyle = {}
  const listStack: { ordered: boolean; n: number }[] = []
  let pendingPrefix = ''

  const flush = () => {
    if (runs.length) blocks.push(new Paragraph({ children: runs }))
    runs = []
  }
  const pushText = (raw: string) => {
    const text = decodeEntities(raw.replace(/\s+/g, ' '))
    if (!text.trim() && !runs.length) return
    if (pendingPrefix) {
      runs.push(new TextRun({ text: pendingPrefix }))
      pendingPrefix = ''
    }
    runs.push(new TextRun({ text, ...style }))
  }

  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) {
      pushText(m[4])
      continue
    }
    const closing = m[1] === '/'
    const tag = m[2].toLowerCase()
    const attrs = m[3] ?? ''
    switch (tag) {
      case 'b':
      case 'strong':
        style.bold = !closing || undefined
        break
      case 'i':
      case 'em':
        style.italics = !closing || undefined
        break
      case 'u':
        style.underline = closing ? undefined : { type: 'single' }
        break
      case 'sub':
        style.subScript = !closing || undefined
        break
      case 'sup':
        style.superScript = !closing || undefined
        break
      case 'br':
        flush()
        break
      case 'p':
      case 'div':
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
      case 'tr':
        flush()
        break
      case 'td':
      case 'th':
        if (closing) runs.push(new TextRun({ text: '\t' }))
        break
      case 'ul':
      case 'ol':
        flush()
        if (closing) listStack.pop()
        else listStack.push({ ordered: tag === 'ol', n: 0 })
        break
      case 'li':
        flush()
        if (!closing) {
          const top = listStack[listStack.length - 1]
          if (top?.ordered) pendingPrefix = `${++top.n}. `
          else pendingPrefix = '• '
        }
        break
      case 'img': {
        const s = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1] ?? ''
        const alt = decodeEntities(attrs.match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? '')
        flush()
        blocks.push(imageBlock(s, alt))
        break
      }
      default:
        break
    }
  }
  flush()
  return blocks
}

const para = (text: string, s: RunStyle = {}): Paragraph => new Paragraph({ children: [new TextRun({ text, ...s })] })

const labelled = (label: string, text: string): Paragraph =>
  new Paragraph({ children: [new TextRun({ text: `${label} `, bold: true }), new TextRun({ text })] })

const letter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`)

function mcqBlocks(p: McqPart, withAnswers: boolean): Block[] {
  const out: Block[] = [...htmlToBlocks(mcqStimulus(p))]
  p.options.forEach((o, i) => {
    const text = htmlToText(o.text)
    const mark = withAnswers && o.correct
    const children = [
      new TextRun({ text: `${letter(i)}. `, bold: true }),
      new TextRun({ text, bold: mark }),
      ...(mark ? [new TextRun({ text: '  ✓ riktig', bold: true, color: '1B7F3B' })] : [])
    ]
    out.push(new Paragraph({ children, indent: { left: 360 } }))
    if (withAnswers && o.rationale?.trim()) {
      out.push(new Paragraph({ children: [new TextRun({ text: o.rationale.trim(), italics: true, color: '555555' })], indent: { left: 720 } }))
    }
  })
  if (p.shuffle) out.push(para('Alternativene stokkes for hver kandidat.', { italics: true, color: '555555' }))
  return out
}

function cell(text: string, bold = false): TableCell {
  const lines = text.split('\n')
  return new TableCell({
    children: lines.map((l) => para(l, { bold })),
    width: { size: 0, type: WidthType.AUTO }
  })
}

function classificationBlocks(p: ClassificationPart, withAnswers: boolean): Block[] {
  const out: Block[] = [...htmlToBlocks(p.stimulus)]
  const byId = new Map(p.items.map((i) => [i.id, i.text]))
  const cols = Math.max(1, p.columns.length)
  const hasRows = p.rows.length > 0
  const rows = hasRows ? p.rows.length : 1
  if (!withAnswers) out.push(labelled('Elementer:', p.items.map((i) => i.text).join(' · ')))
  const header = new TableRow({
    tableHeader: true,
    children: [...(hasRows ? [cell('', true)] : []), ...Array.from({ length: cols }, (_, c) => cell(p.columns[c] ?? '', true))]
  })
  const body: TableRow[] = []
  for (let r = 0; r < rows; r++) {
    const cells: TableCell[] = []
    if (hasRows) cells.push(cell(p.rows[r], true))
    for (let c = 0; c < cols; c++) {
      const ids = p.cells[r * cols + c] ?? []
      cells.push(cell(withAnswers ? ids.map((id) => byId.get(id) ?? '').join('\n') : ''))
    }
    body.push(new TableRow({ children: cells }))
  }
  const border = { style: BorderStyle.SINGLE, size: 4, color: '888888' }
  out.push(
    new Table({
      rows: [header, ...body],
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border }
    })
  )
  if (withAnswers) {
    const placed = new Set(p.cells.flat())
    const wrong = p.items.filter((i) => !placed.has(i.id)).map((i) => i.text)
    if (wrong.length) out.push(labelled('Feil alternativer (hører ikke hjemme noe sted):', wrong.join(' · ')))
  }
  return out
}

function imageLabelBlocks(p: ImageLabelPart, withAnswers: boolean): Block[] {
  const out: Block[] = [...htmlToBlocks(p.stimulus), ...refImage(p.image)]
  if (!p.image && p.imageDescription.trim()) out.push(labelled('Bilde (mangler):', p.imageDescription.trim()))
  const sorted = (a: string[]) => [...a].sort((x, y) => x.localeCompare(y, 'nb'))
  if (p.variant === 'text') {
    p.containers.forEach((c, i) => out.push(para(`Boks ${i + 1}: ${withAnswers ? c.answer : '______'}`)))
  } else if (p.variant === 'drag') {
    out.push(labelled('Merkelapper:', sorted(labelPool(p)).join(' · ')))
    p.containers.forEach((c, i) => out.push(para(`Boks ${i + 1}: ${withAnswers ? c.answer : '______'}`)))
  } else {
    p.containers.forEach((c, i) => {
      const choices = sorted([...new Set([c.answer, ...c.choices].map((x) => x.trim()).filter(Boolean))])
      out.push(
        new Paragraph({
          children: [
            new TextRun({ text: `Boks ${i + 1}: `, bold: true }),
            ...choices.flatMap((ch, k) => [
              ...(k ? [new TextRun({ text: ' / ' })] : []),
              new TextRun({ text: ch, bold: withAnswers && ch === c.answer.trim() })
            ])
          ]
        })
      )
    })
  }
  return out
}

function partBlocks(p: Part, withAnswers: boolean): Block[] {
  switch (p.type) {
    case 'mcq':
      return mcqBlocks(p, withAnswers)
    case 'essay':
    case 'mathessay':
    case 'chemessay':
      return [
        ...htmlToBlocks(p.stimulus),
        para(p.maxWords > 0 ? `Ordgrense: ${p.maxWords} ord.` : 'Ingen ordgrense.', { italics: true })
      ]
    case 'classification':
      return classificationBlocks(p, withAnswers)
    case 'cloze': {
      const slots = clozeSlots(p.text)
      let i = 0
      const enc = looksLikeHtml(p.text) ? escapeHtml : (x: string) => x
      const text = p.text.replace(/\[\[([\s\S]+?)\]\]/g, () => {
        const s = slots[i++] ?? { answer: '', choices: [] }
        if (p.variant === 'dropdown') {
          const all = [...new Set([s.answer, ...s.choices])].sort((x, y) => x.localeCompare(y, 'nb'))
          return enc(`[${all.map((c) => (withAnswers && c === s.answer ? `${c} ✓` : c)).join(' / ')}]`)
        }
        return enc(withAnswers ? `______ [${s.answer}]` : '______')
      })
      return [...htmlToBlocks(p.stimulus), ...htmlToBlocks(text)]
    }
    case 'imagelabel':
      return imageLabelBlocks(p, withAnswers)
    case 'drawing': {
      const out: Block[] = [...htmlToBlocks(p.stimulus), ...refImage(p.image)]
      if (!p.image && p.imageDescription.trim()) out.push(labelled('Bakgrunnsbilde (mangler):', p.imageDescription.trim()))
      out.push(para('Kandidaten svarer ved å tegne i oppgaven.', { italics: true }))
      return out
    }
    case 'fileupload':
      return [...htmlToBlocks(p.stimulus), para(`Kandidaten laster opp inntil ${p.maxFiles} fil(er).`, { italics: true })]
    case 'passage':
      return [...(p.heading.trim() ? [para(p.heading.trim(), { bold: true })] : []), ...htmlToBlocks(p.stimulus)]
    case 'raw':
      return [
        ...htmlToBlocks(p.stimulus),
        para(`(WISEflow-typen «${p.learnosityType}» kan ikke vises her.)`, { italics: true })
      ]
  }
}

function answerBlocks(p: Part): Block[] {
  if (p.type === 'passage') return []
  const out: Block[] = [labelled('Poenggivning:', describeScoring(p))]
  if (p.answerKey.trim()) {
    out.push(para('Fasit / sensorveiledning:', { bold: true }))
    out.push(...htmlToBlocks(p.answerKey))
  }
  return out
}

function taskBlocks(t: Task, n: number, withAnswers: boolean): Block[] {
  const out: Block[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: n > 1,
      children: [new TextRun({ text: `Oppgave ${n}: ${t.title || 'Uten tittel'} (${fmt(taskPoints(t))} poeng)` })]
    })
  ]
  if (t.topic.trim()) out.push(labelled('Tema:', t.topic.trim()))
  const multi = t.parts.length > 1
  t.parts.forEach((p, i) => {
    const label = TYPE_LABELS[p.type] + (p.type === 'passage' ? '' : ` – ${fmt(p.points)} poeng`)
    out.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [new TextRun({ text: multi ? `${n}${String.fromCharCode(97 + i)}) ${label}` : label })]
      })
    )
    out.push(...partBlocks(p, withAnswers))
    if (withAnswers) out.push(...answerBlocks(p))
  })
  return out
}

export function projectToDocument(project: Project, opts: DocxOptions): Document {
  const now = opts.now ?? new Date()
  const title = project.title || 'Prøve'
  const intro: Block[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title })] }),
    para(opts.withAnswers ? 'Versjon for ekstern kontroll – med fasit' : 'Versjon uten fasit (slik kandidaten ser oppgavene)', {
      italics: true
    }),
    ...(project.courseCode.trim() ? [labelled('Emnekode:', project.courseCode.trim())] : []),
    ...(project.semester.trim() ? [labelled('Semester:', project.semester.trim())] : []),
    labelled('Antall oppgaver:', String(project.tasks.length)),
    labelled('Sum poeng:', fmt(projectPoints(project))),
    labelled('Dato:', now.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }))
  ]
  const children = [...intro, ...project.tasks.flatMap((t, i) => taskBlocks(t, i + 1, opts.withAnswers))]
  return new Document({
    creator: 'Oppgaveverksted',
    title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [
      {
        headers: {
          default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: title, color: '777777', size: 18 })] })] })
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ children: ['Side ', PageNumber.CURRENT, ' av ', PageNumber.TOTAL_PAGES], size: 18, color: '777777' })]
              })
            ]
          })
        },
        children
      }
    ]
  })
}

export async function projectToDocx(project: Project, opts: DocxOptions): Promise<Uint8Array> {
  const buf = await Packer.toArrayBuffer(projectToDocument(project, opts))
  return new Uint8Array(buf)
}
