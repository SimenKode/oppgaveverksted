// Canvas QTI 1.2 export: the flavour Canvas Classic Quizzes exports and
// imports (New Quizzes imports it too). The zip holds imsmanifest.xml, the
// assessment at <ident>/<ident>.xml, and embedded images under
// web_resources/, referenced from question HTML as $IMS-CC-FILEBASE$/...
// (the same convention Canvas uses in its own exports).
//
// Canvas keeps SCORE on a 0–100 scale and scales it by points_possible.

import { zipSync, strToU8 } from 'fflate'
import type {
  ClassificationPart,
  ClozePart,
  ImageLabelPart,
  ImageRef,
  McqPart,
  Part,
  Project,
  Task
} from '../model'
import { TYPE_LABELS, labelPool, mcqStimulus, clozeSlots } from '../model'
import { escapeHtml, flattenFeatures, htmlToText, looksLikeHtml, toHtml } from '../html'
import { decodeDataUrl } from './dataurl'

export interface QtiResult {
  /** Path inside the zip → XML text */
  xml: Record<string, string>
  /** Path inside the zip → image bytes */
  files: Record<string, Uint8Array>
  assessmentIdent: string
}

const xmlEsc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Strip characters XML 1.0 forbids
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const pts = (n: number): string => (Number.isFinite(n) ? n : 0).toFixed(1)

const pct = (n: number): string => String(Math.round(n * 10000) / 10000)

function randomHex(n: number): string {
  let s = ''
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16)
  return s
}

/** Per-export state: ids and embedded images */
class Ctx {
  private next = 1000
  files: Record<string, Uint8Array> = {}
  private seen = new Map<string, string>()
  private imgNo = 0

  id(): string {
    return String(this.next++)
  }

  /** Move data: URLs in HTML into the zip and point the HTML at them; WISEflow pop-ups become text */
  html(html: string): string {
    return flattenFeatures(html).replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(data:[^"']+)\2/gi, (_m, pre: string, q: string, src: string) => {
      return `${pre}${q}${this.image(src)}${q}`
    })
  }

  image(src: string): string {
    if (!src.startsWith('data:')) return src
    const cached = this.seen.get(src)
    if (cached) return cached
    const img = decodeDataUrl(src)
    if (!img) return src
    const name = `images/bilde${++this.imgNo}.${img.ext}`
    this.files[`web_resources/${name}`] = img.bytes
    const ref = `$IMS-CC-FILEBASE$/${name}`
    this.seen.set(src, ref)
    return ref
  }
}

function imgTag(img: ImageRef | null): string {
  if (!img) return ''
  const w = img.width > 0 ? ` width="${Math.min(800, Math.round(img.width))}"` : ''
  return `<p><img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt || '')}"${w}></p>`
}

function meta(fields: [string, string][]): string {
  return (
    '<itemmetadata><qtimetadata>' +
    fields
      .map(([l, e]) => `<qtimetadatafield><fieldlabel>${l}</fieldlabel><fieldentry>${xmlEsc(e)}</fieldentry></qtimetadatafield>`)
      .join('') +
    '</qtimetadata></itemmetadata>'
  )
}

const mat = (html: string, type: 'text/html' | 'text/plain' = 'text/html'): string =>
  `<material><mattext texttype="${type}">${xmlEsc(html)}</mattext></material>`

function textMat(text: string): string {
  const t = text.trim()
  return looksLikeHtml(t) ? mat(t) : mat(t, 'text/plain')
}

const OUTCOMES = '<outcomes><decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/></outcomes>'

const FB_LINK =
  '<respcondition continue="Yes"><conditionvar><other/></conditionvar><displayfeedback feedbacktype="Response" linkrefid="general_fb"/></respcondition>'

interface Built {
  type: string
  points: number
  answerIds?: string[]
  presentation: string
  resprocessing: string
}

function buildMcq(p: McqPart, ctx: Ctx): Built {
  const ids = p.options.map(() => ctx.id())
  const correct = p.options.flatMap((o, i) => (o.correct ? [ids[i]] : []))
  const multiple = correct.length > 1
  const labels = p.options
    .map((o, i) => `<response_label ident="${ids[i]}">${textMat(ctx.html(o.text))}</response_label>`)
    .join('')
  const presentation =
    mat(ctx.html(mcqStimulus(p))) +
    `<response_lid ident="response1" rcardinality="${multiple ? 'Multiple' : 'Single'}"><render_choice>${labels}</render_choice></response_lid>`
  let cond: string
  if (multiple) {
    cond =
      '<and>' +
      ids.map((id) => (correct.includes(id) ? `<varequal respident="response1">${id}</varequal>` : `<not><varequal respident="response1">${id}</varequal></not>`)).join('') +
      '</and>'
  } else {
    cond = `<varequal respident="response1">${correct[0] ?? ''}</varequal>`
  }
  const resprocessing =
    OUTCOMES + FB_LINK + `<respcondition continue="No"><conditionvar>${cond}</conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition>`
  return {
    type: multiple ? 'multiple_answers_question' : 'multiple_choice_question',
    points: p.points,
    answerIds: ids,
    presentation,
    resprocessing
  }
}

const NO_CATEGORY = 'Hører ikke til noen kategori'

function buildMatching(p: ClassificationPart, ctx: Ctx): Built {
  const cols = Math.max(1, p.columns.length)
  const hasRows = p.rows.length > 0
  const rows = hasRows ? p.rows.length : 1
  // Right side: one choice per cell
  const rights: { id: string; text: string; cell: number }[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const col = p.columns[c] ?? `Kolonne ${c + 1}`
      rights.push({ id: ctx.id(), text: hasRows ? `${p.rows[r]} – ${col}` : col, cell: r * cols + c })
    }
  }
  const cellOf = new Map<string, number>()
  p.cells.forEach((ids, cell) => ids.forEach((id) => cellOf.set(id, cell)))
  const distractors = p.items.filter((i) => !cellOf.has(i.id))
  // Items that belong nowhere get their own right-side choice
  const none = distractors.length ? { id: ctx.id(), text: NO_CATEGORY, cell: -1 } : null
  const allRights = none ? [...rights, none] : rights
  const choices = allRights
    .map((r) => `<response_label ident="${r.id}">${mat(r.text, 'text/plain')}</response_label>`)
    .join('')
  const lefts = p.items.map((it) => {
    const cell = cellOf.get(it.id)
    const right = cell === undefined ? none! : rights.find((r) => r.cell === cell)!
    return { id: ctx.id(), text: it.text, right: right.id }
  })
  const share = lefts.length ? 100 / lefts.length : 0
  const lids = lefts
    .map((l) => `<response_lid ident="response_${l.id}">${textMat(l.text)}<render_choice>${choices}</render_choice></response_lid>`)
    .join('')
  const conds = lefts
    .map(
      (l) =>
        `<respcondition><conditionvar><varequal respident="response_${l.id}">${l.right}</varequal></conditionvar><setvar varname="SCORE" action="Add">${pct(share)}</setvar></respcondition>`
    )
    .join('')
  return {
    type: 'matching_question',
    points: p.points,
    answerIds: lefts.map((l) => l.id),
    presentation: mat(ctx.html(toHtml(p.stimulus))) + lids,
    resprocessing: OUTCOMES + FB_LINK + conds
  }
}

function blanksQuestion(
  type: 'fill_in_multiple_blanks_question' | 'multiple_dropdowns_question',
  points: number,
  stimulusHtml: string,
  blanks: { name: string; choices: string[]; answer: string }[],
  ctx: Ctx
): Built {
  const answerIds: string[] = []
  const share = blanks.length ? 100 / blanks.length : 0
  let lids = ''
  let conds = ''
  for (const b of blanks) {
    const ids = b.choices.map(() => ctx.id())
    answerIds.push(...ids)
    const correctIdx = b.choices.indexOf(b.answer)
    lids +=
      `<response_lid ident="response_${b.name}">${mat(b.name, 'text/plain')}<render_choice>` +
      b.choices.map((c, i) => `<response_label ident="${ids[i]}">${mat(c, 'text/plain')}</response_label>`).join('') +
      '</render_choice></response_lid>'
    if (correctIdx >= 0) {
      conds += `<respcondition><conditionvar><varequal respident="response_${b.name}">${ids[correctIdx]}</varequal></conditionvar><setvar varname="SCORE" action="Add">${pct(share)}</setvar></respcondition>`
    }
  }
  return {
    type,
    points,
    answerIds,
    presentation: mat(stimulusHtml) + lids,
    resprocessing: OUTCOMES + FB_LINK + conds
  }
}

function buildCloze(p: ClozePart, ctx: Ctx): Built {
  const slots = clozeSlots(p.text)
  let i = 0
  const text = p.text.replace(/\[\[(.+?)\]\]/g, () => `[blank${++i}]`)
  const html = [toHtml(p.stimulus), toHtml(text)].filter(Boolean).join('\n')
  const dropdown = p.variant === 'dropdown'
  return blanksQuestion(
    dropdown ? 'multiple_dropdowns_question' : 'fill_in_multiple_blanks_question',
    p.points,
    ctx.html(html),
    slots.map((s, k) => ({
      name: `blank${k + 1}`,
      choices: dropdown ? sortNb([...new Set([s.answer, ...s.choices])]) : [s.answer],
      answer: s.answer
    })),
    ctx
  )
}

function sortNb(a: string[]): string[] {
  return [...a].sort((x, y) => x.localeCompare(y, 'nb'))
}

function buildImageLabel(p: ImageLabelPart, ctx: Ctx): Built {
  const pool = sortNb(labelPool(p))
  const lines = p.containers.map((_, i) => `Boks ${i + 1}: [boks${i + 1}]`).join('<br>')
  const html = [toHtml(p.stimulus), imgTag(p.image), `<p>${lines}</p>`].filter(Boolean).join('\n')
  const blanks = p.containers.map((c, i) => {
    const answer = c.answer.trim()
    const choices =
      p.variant === 'text'
        ? [answer]
        : p.variant === 'drag'
          ? pool
          : sortNb([...new Set([answer, ...c.choices.map((x) => x.trim())].filter(Boolean))])
    return { name: `boks${i + 1}`, choices, answer }
  })
  return blanksQuestion(p.variant === 'text' ? 'fill_in_multiple_blanks_question' : 'multiple_dropdowns_question', p.points, ctx.html(html), blanks, ctx)
}

function buildPart(p: Part, ctx: Ctx): Built {
  switch (p.type) {
    case 'mcq':
      return buildMcq(p, ctx)
    case 'essay':
    case 'mathessay':
    case 'chemessay': {
      const limit = p.maxWords > 0 ? `<p><em>Ordgrense: ${p.maxWords} ord.</em></p>` : ''
      return {
        type: 'essay_question',
        points: p.points,
        presentation:
          mat(ctx.html(toHtml(p.stimulus) + limit)) +
          '<response_str ident="response1" rcardinality="Single"><render_fib><response_label ident="answer1" rshuffle="No"/></render_fib></response_str>',
        resprocessing: OUTCOMES + FB_LINK + '<respcondition continue="No"><conditionvar><other/></conditionvar></respcondition>'
      }
    }
    case 'fileupload':
      return { type: 'file_upload_question', points: p.points, presentation: mat(ctx.html(toHtml(p.stimulus))), resprocessing: OUTCOMES + FB_LINK }
    case 'drawing': {
      const note = '<p><em>Last opp tegningen eller skissen din som bilde eller PDF.</em></p>'
      return {
        type: 'file_upload_question',
        points: p.points,
        presentation: mat(ctx.html(toHtml(p.stimulus) + imgTag(p.image) + note)),
        resprocessing: OUTCOMES + FB_LINK
      }
    }
    case 'classification':
      return buildMatching(p, ctx)
    case 'cloze':
      return buildCloze(p, ctx)
    case 'imagelabel':
      return buildImageLabel(p, ctx)
    case 'passage': {
      const head = p.heading.trim() ? `<h3>${escapeHtml(p.heading)}</h3>` : ''
      return { type: 'text_only_question', points: 0, presentation: mat(ctx.html(head + toHtml(p.stimulus))), resprocessing: '' }
    }
    case 'raw': {
      const note = `<p><em>Denne delen (WISEflow-typen «${escapeHtml(p.learnosityType)}») kan ikke gjøres om til Canvas og er hoppet over.</em></p>`
      return { type: 'text_only_question', points: 0, presentation: mat(note + ctx.html(toHtml(p.stimulus))), resprocessing: '' }
    }
  }
}

function feedbackText(p: Part): string {
  const parts: string[] = []
  if (p.answerKey.trim()) parts.push(toHtml(p.answerKey))
  if (p.type === 'mcq') {
    const why = p.options.filter((o) => o.rationale?.trim())
    if (why.length) {
      parts.push(
        '<ul>' +
          why.map((o) => `<li>${escapeHtml(htmlToText(o.text))}${o.correct ? ' (riktig)' : ''}: ${escapeHtml(o.rationale!.trim())}</li>`).join('') +
          '</ul>'
      )
    }
  }
  return parts.join('\n')
}

function itemXml(task: Task, p: Part, index: number, count: number, ctx: Ctx): string {
  const b = buildPart(p, ctx)
  const ident = 'i' + randomHex(32)
  const title = (task.title || TYPE_LABELS[p.type]) + (count > 1 ? ` (${index + 1}/${count})` : '')
  const fields: [string, string][] = [
    ['question_type', b.type],
    ['points_possible', pts(b.points)],
    ['original_answer_ids', (b.answerIds ?? []).join(',')],
    ['assessment_question_identifierref', 'q' + randomHex(32)]
  ]
  const fb = feedbackText(p)
  const resp = b.resprocessing ? `<resprocessing>${b.resprocessing}</resprocessing>` : ''
  const feedback = fb ? `<itemfeedback ident="general_fb"><flow_mat>${mat(ctx.html(fb))}</flow_mat></itemfeedback>` : ''
  // Without feedback the link in resprocessing would dangle
  const respFixed = fb ? resp : resp.replace(FB_LINK, '')
  return `<item ident="${ident}" title="${xmlEsc(title)}">${meta(fields)}<presentation>${b.presentation}</presentation>${respFixed}${feedback}</item>`
}

export function projectToQti(project: Project): QtiResult {
  const ctx = new Ctx()
  const assessmentIdent = 'g' + randomHex(32)
  const title = project.title || 'Quiz'
  const items = project.tasks.flatMap((t) => t.parts.map((p, i) => itemXml(t, p, i, t.parts.length, ctx))).join('\n')
  const assessment =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/ims_qtiasiv1p2 http://www.imsglobal.org/xsd/ims_qtiasiv1p2p1.xsd">\n' +
    `<assessment ident="${assessmentIdent}" title="${xmlEsc(title)}">` +
    '<qtimetadata><qtimetadatafield><fieldlabel>cc_maxattempts</fieldlabel><fieldentry>1</fieldentry></qtimetadatafield></qtimetadata>' +
    `<section ident="root_section">\n${items}\n</section></assessment></questestinterop>\n`

  const fileResources = Object.keys(ctx.files)
    .map((path, i) => `<resource identifier="r${i + 1}_${randomHex(8)}" type="webcontent" href="${xmlEsc(path)}"><file href="${xmlEsc(path)}"/></resource>`)
    .join('\n')
  const manifest =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<manifest identifier="m${randomHex(32)}" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1" xmlns:lom="http://ltsc.ieee.org/xsd/imsccv1p1/LOM/resource" xmlns:imsmd="http://www.imsglobal.org/xsd/imsmd_v1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1 http://www.imsglobal.org/xsd/imscp_v1p1.xsd http://ltsc.ieee.org/xsd/imsccv1p1/LOM/resource http://www.imsglobal.org/profile/cc/ccv1p1/LOM/ccv1p1_lomresource_v1p0.xsd http://www.imsglobal.org/xsd/imsmd_v1p2 http://www.imsglobal.org/xsd/imsmd_v1p2p2.xsd">\n` +
    `<metadata><schema>IMS Content</schema><schemaversion>1.1.3</schemaversion><imsmd:lom><imsmd:general><imsmd:title><imsmd:string>${xmlEsc(title)}</imsmd:string></imsmd:title></imsmd:general></imsmd:lom></metadata>\n` +
    '<organizations/>\n<resources>\n' +
    `<resource identifier="${assessmentIdent}" type="imsqti_xmlv1p2"><file href="${assessmentIdent}/${assessmentIdent}.xml"/></resource>\n` +
    (fileResources ? fileResources + '\n' : '') +
    '</resources>\n</manifest>\n'

  return {
    xml: { 'imsmanifest.xml': manifest, [`${assessmentIdent}/${assessmentIdent}.xml`]: assessment },
    files: ctx.files,
    assessmentIdent
  }
}

/** The assessment XML only (for tests and previews) */
export function projectToQtiXml(project: Project): string {
  const r = projectToQti(project)
  return r.xml[`${r.assessmentIdent}/${r.assessmentIdent}.xml`]
}

/** Zip ready for Canvas: Settings → Import course content → QTI .zip file */
export function projectToQtiZip(project: Project): Uint8Array {
  const r = projectToQti(project)
  const entries: Record<string, Uint8Array> = {}
  for (const [path, text] of Object.entries(r.xml)) entries[path] = strToU8(text)
  for (const [path, bytes] of Object.entries(r.files)) entries[path] = bytes
  return zipSync(entries, { level: 6 })
}
