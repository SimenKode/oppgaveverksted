// WISEflow import/export. WISEflow's content bank is built on Learnosity, and
// its JSON export is a list of Learnosity items: {"data": [item...], "metadata": {...}}.
// Each item is one WISEflow section; definition.widgets gives the order of
// its questions (widget_type "response") and features (passage).
//
// Field mapping confirmed by exports from WISEflow: mcq, longtextV2,
// formulaessayV2, chemistryessayV2, classification, imageclozeassociationV2,
// imageclozetext, clozetext, clozedropdown, drawing, fileupload,
// sharedpassage, association, sortlist, and rich text in every field
// (28.11.2026). Not yet confirmed: imageclozedropdown, and importing a file
// made by the program. See docs/formater.md.

import type {
  ClassificationPart,
  ClozePart,
  DrawingPart,
  EssayPart,
  FileUploadPart,
  ImageLabelPart,
  ImageRef,
  McqPart,
  Part,
  PassagePart,
  Project,
  RawPart,
  Task
} from '../model'
import { clozeBlanks, clozeSlots, clozeTemplate, labelPool, mcqStimulus, uid } from '../model'
import { cleanEditorJunk, escapeHtml, hasMath, htmlToText, looksLikeHtml, snippet, toHtml } from '../html'
import { scoringFor } from '../scoring'

type Json = Record<string, unknown>

/** Names WISEflow shows for each widget (metadata.name in its export) */
const WIDGET_NAMES: Record<string, string> = {
  mcq: 'Blokk-UI',
  longtextV2: 'Essay',
  formulaessayV2: 'Matematisk essay',
  chemistryessayV2: 'Kjemisk essay',
  classification: 'Klassifisering',
  imageclozeassociationV2: 'Merkelappbilde med dra og slipp',
  imageclozedropdown: 'Merkelappbilde med rullgardin',
  imageclozetext: 'Merkelappbilde',
  clozetext: 'Fyll ut tekst',
  clozedropdown: 'Fyll ut tekst med drop-down',
  drawing: 'Tegning',
  fileupload: 'Filopplastning',
  sharedpassage: 'Passasje'
}

const ESSAY_FORMATTING = ['bold', 'italic', 'underline', '|', 'unorderedList', 'orderedList', 'charactermap']
// As WISEflow writes them for math and chemistry essays (confirmed by an export)
const FORMULA_FORMATTING = ['bold', 'italic', 'underline', '|', 'indentIncrease', 'indentDecrease', '|', 'formulaEditor', '|', 'undo', 'redo']

/** "#1565c0" → "rgba(21, 101, 192, 1)", the form WISEflow uses for drawing colours */
export function hexToRgba(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  if (!m) return hex
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, 1)`
}

export function rgbaToHex(c: string): string {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c)
  if (!m) return c
  return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
}

export interface WiseflowExportOptions {
  /** WISEflow user id for metadata.created_by (optional) */
  createdBy?: number
  /** Also put the answer key in the item's author note */
  answerKeyInNote?: boolean
  /**
   * Keep the ids from an earlier WISEflow import as item/widget references.
   * Off by default: fresh references make WISEflow create new sections and
   * never touch existing ones.
   */
  keepReferences?: boolean
  now?: Date
}

function validation(p: Part, validResponse: unknown): Json {
  const s = scoringFor(p)!
  const v: Json = {
    allow_negative_scores: false,
    scoring_type: s.scoringType,
    valid_response: { score: p.points, value: validResponse }
  }
  if (s.penalty > 0) v.penalty = s.penalty
  if (s.scoringType === 'partialMatchV2') v.rounding = s.rounding
  return v
}

function imageSrc(img: ImageRef | null): Json | null {
  if (!img) return null
  return { src: img.src, width: img.width, height: img.height, alt: img.alt || '' }
}

/** Learnosity's answer fields: one per blank, in the order the blanks come */
function slotTemplate(text: string): string {
  return toHtml(clozeTemplate(text))
}

function extras(p: Part, data: Json): Json {
  if (p.answerKey.trim()) data.instructor_stimulus = toHtml(p.answerKey)
  return data
}

/** Learnosity question data for one part, or null for passages */
export function partToLearnosity(p: Part): { type: string; widgetType: 'response' | 'feature'; data: Json } {
  switch (p.type) {
    case 'mcq': {
      const values = p.options.map((_, i) => String(i))
      const correct = p.options.flatMap((o, i) => (o.correct ? [values[i]] : []))
      const data: Json = {
        type: 'mcq',
        stimulus: mcqStimulus(p),
        options: p.options.map((o, i) => ({ label: toHtml(o.text).replace(/^<p>([\s\S]*)<\/p>$/, '$1'), value: values[i] })),
        multiple_responses: correct.length > 1,
        shuffle_options: p.shuffle,
        ui_style: { choice_label: 'upper-alpha', type: 'block' },
        validation: validation(p, correct)
      }
      // Why each option is right or wrong: WISEflow keeps it per option, for authors only
      if (p.options.some((o) => o.rationale?.trim())) data.metadata = { distractor_rationale_response_level: p.options.map((o) => toHtml(o.rationale ?? '')) }
      return { type: 'mcq', widgetType: 'response', data: extras(p, data) }
    }
    case 'essay':
    case 'mathessay':
    case 'chemessay': {
      const type = p.type === 'essay' ? 'longtextV2' : p.type === 'mathessay' ? 'formulaessayV2' : 'chemistryessayV2'
      const formula = p.type !== 'essay'
      const data: Json = {
        type,
        stimulus: toHtml(p.stimulus),
        submit_over_limit: true,
        validation: { max_score: p.points }
      }
      if (formula) {
        data.is_math = true
        data.formatting_options = FORMULA_FORMATTING
        data.ui_style = { default_mode: 'math', fontsize: '' }
        // Manual: "Algebra" and "Greske bokstaver"; chemistry as WISEflow sets it up
        data.symbols = p.type === 'mathessay' ? ['algebra', 'greek'] : ['chemistry', 'qwerty']
      } else {
        data.character_map = true
        data.formatting_options = ESSAY_FORMATTING
      }
      if (p.maxWords > 0) {
        data.max_length = p.maxWords
        data.show_word_limit = 'always'
      } else if (!formula) {
        data.show_word_limit = 'off'
      }
      if (p.showWordCount || !formula) data.show_word_count = p.showWordCount
      return { type, widgetType: 'response', data: extras(p, data) }
    }
    case 'classification': {
      const cols = Math.max(1, p.columns.length)
      const rows = Math.max(1, p.rows.length)
      const index = new Map(p.items.map((it, i) => [it.id, i]))
      const value: number[][] = []
      for (let c = 0; c < rows * cols; c++) {
        value.push((p.cells[c] ?? []).map((id) => index.get(id)).filter((i): i is number => i !== undefined))
      }
      const ui: Json = { column_count: cols, column_titles: p.columns }
      if (p.rows.length) {
        ui.row_count = rows
        ui.row_titles = p.rows
        const longest = Math.max(...p.rows.map((r) => r.length))
        ui.row_titles_width = `${Math.min(300, Math.max(120, longest * 8))}px`
      }
      const data: Json = {
        type: 'classification',
        stimulus: toHtml(p.stimulus),
        possible_responses: p.items.map((i) => i.text),
        ui_style: ui,
        shuffle_options: p.shuffle,
        validation: validation(p, value)
      }
      return { type: 'classification', widgetType: 'response', data: extras(p, data) }
    }
    case 'imagelabel': {
      const containers = p.containers.map((c) => ({
        x: round2(c.x),
        y: round2(c.y),
        width: `${round2(c.w)}%`,
        height: `${round2(c.h)}%`,
        aria_label: ''
      }))
      if (p.variant === 'text') {
        const data: Json = {
          type: 'imageclozetext',
          stimulus: toHtml(p.stimulus),
          image: imageSrc(p.image),
          response_positions: p.containers.map((c) => ({ x: round2(c.x), y: round2(c.y) })),
          response_container: { pointer: 'left' },
          aria_labels: p.containers.map(() => ''),
          validation: validation(
            p,
            p.containers.map((c) => c.answer.trim())
          )
        }
        return { type: 'imageclozetext', widgetType: 'response', data: extras(p, data) }
      }
      if (p.variant === 'drag') {
        const data: Json = {
          type: 'imageclozeassociationV2',
          stimulus: toHtml(p.stimulus),
          image: imageSrc(p.image),
          possible_responses: labelPool(p),
          response_containers: containers,
          shuffle_options: p.shuffle,
          validation: validation(
            p,
            p.containers.map((c) => [c.answer.trim()])
          )
        }
        return { type: 'imageclozeassociationV2', widgetType: 'response', data: extras(p, data) }
      }
      const data: Json = {
        type: 'imageclozedropdown',
        stimulus: toHtml(p.stimulus),
        image: imageSrc(p.image),
        possible_responses: p.containers.map((c) => uniq([c.answer, ...c.choices])),
        response_containers: containers,
        validation: validation(
          p,
          p.containers.map((c) => c.answer.trim())
        )
      }
      return { type: 'imageclozedropdown', widgetType: 'response', data: extras(p, data) }
    }
    case 'cloze': {
      if (p.variant === 'dropdown') {
        const slots = clozeSlots(p.text)
        const data: Json = {
          type: 'clozedropdown',
          stimulus: toHtml(p.stimulus),
          template: slotTemplate(p.text),
          possible_responses: slots.map((s) => uniq([s.answer, ...s.choices])),
          response_container: { pointer: 'left' },
          shuffle_options: true,
          validation: validation(
            p,
            slots.map((s) => s.answer)
          )
        }
        return { type: 'clozedropdown', widgetType: 'response', data: extras(p, data) }
      }
      const data: Json = {
        type: 'clozetext',
        stimulus: toHtml(p.stimulus),
        template: slotTemplate(p.text),
        case_sensitive: p.caseSensitive,
        validation: validation(p, clozeBlanks(p.text))
      }
      return { type: 'clozetext', widgetType: 'response', data: extras(p, data) }
    }
    case 'drawing': {
      const data: Json = {
        type: 'drawing',
        stimulus: toHtml(p.stimulus),
        line_color: p.lineColors.map(hexToRgba),
        validation: { max_score: p.points }
      }
      if (p.lineWidth !== 5) data.line_width = p.lineWidth
      if (p.image) data.image = { source: p.image.src, alt: p.image.alt, width: p.image.width, height: p.image.height }
      return { type: 'drawing', widgetType: 'response', data: extras(p, data) }
    }
    case 'fileupload': {
      const data: Json = {
        type: 'fileupload',
        stimulus: toHtml(p.stimulus),
        allow_pdf: true,
        allow_jpg: true,
        allow_gif: true,
        allow_png: true,
        max_files: p.maxFiles,
        validation: { max_score: p.points }
      }
      return { type: 'fileupload', widgetType: 'response', data: extras(p, data) }
    }
    case 'passage': {
      const data: Json = {
        type: 'sharedpassage',
        heading: p.heading,
        content: toHtml(p.stimulus)
      }
      if (hasMath(p.stimulus)) data.is_math = true
      return { type: 'sharedpassage', widgetType: 'feature', data: extras(p, data) }
    }
    case 'raw': {
      const w = p.widget as Json
      return { type: p.learnosityType, widgetType: p.widgetType, data: (w.data as Json) ?? {} }
    }
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function uniq(a: string[]): string[] {
  return [...new Set(a.map((s) => s.trim()).filter(Boolean))]
}

/** Keys the program writes in full; the imported value is never mixed in */
const REPLACED = new Set(['validation', 'image', 'options', 'possible_responses', 'response_positions', 'response_containers', 'template', 'stimulus', 'content'])
/** Keys that belong to the program: if it leaves them out, the imported value goes too */
const OWNED = ['instructor_stimulus']
/**
 * Settings the program only writes for new parts. The program does not edit
 * them, so an imported value (symbol groups, toolbar, pointer side) wins.
 */
const DEFAULTS = new Set(['symbols', 'formatting_options', 'response_container', 'character_map', 'submit_over_limit', 'shuffle_options'])

/**
 * Put the program's fields on top of the imported widget, so whatever it does
 * not edit (stimulus_review, sample answers, layout, character maps) survives
 * a round trip. Settings objects (ui_style, metadata) are merged one level.
 */
export function withOrigin(p: Part, type: string, data: Json): Json {
  if (!p.origin || p.origin.type !== type || p.type === 'raw') return data
  const out: Json = { ...p.origin.data }
  for (const k of OWNED) if (!(k in data)) delete out[k]
  const plain = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
  for (const [k, v] of Object.entries(data)) {
    const old = out[k]
    // Only parts whose shuffle the lecturer cannot set keep WISEflow's choice
    if (DEFAULTS.has(k) && old !== undefined && !(k === 'shuffle_options' && p.type !== 'cloze')) continue
    if (k === 'aria_labels' && Array.isArray(old) && Array.isArray(v) && old.length === v.length) continue
    if (k === 'image' && plain(old) && plain(v)) {
      // Same picture: keep what WISEflow stored about it (title, scale)
      const o = old as Json
      const n = v as Json
      const same = (o.src ?? o.source) === (n.src ?? n.source)
      out[k] = same ? { ...o, ...n } : v
      continue
    }
    out[k] = !REPLACED.has(k) && plain(old) && plain(v) ? { ...(old as Json), ...(v as Json) } : v
  }
  // Option rationales are the program's (they were read in on import)
  if (p.type === 'mcq') {
    const meta = { ...((out.metadata as Json | undefined) ?? {}) }
    const ours = (data.metadata as Json | undefined)?.distractor_rationale_response_level
    if (ours) meta.distractor_rationale_response_level = ours
    else delete meta.distractor_rationale_response_level
    if (Object.keys(meta).length) out.metadata = meta
    else delete out.metadata
  }
  return out
}

/** Does any text in the widget hold a formula? Then WISEflow must load MathJax (is_math). */
export function anyMath(v: unknown): boolean {
  if (typeof v === 'string') return hasMath(v)
  if (Array.isArray(v)) return v.some(anyMath)
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => k !== 'metadata' && anyMath(x))
  return false
}

export function taskToItem(t: Task, opts: WiseflowExportOptions = {}): Json {
  const widgets: Json[] = []
  const questions: Json[] = []
  const features: Json[] = []
  for (const p of t.parts) {
    const reference = opts.keepReferences && isUuid(p.id) ? p.id : uid()
    const l = partToLearnosity(p)
    const data = withOrigin(p, l.type, l.data)
    if (anyMath(data)) data.is_math = true
    widgets.push({ reference, widget_type: l.widgetType })
    const name = WIDGET_NAMES[l.type] ?? (p.type === 'raw' ? ((p.widget as Json).metadata as Json | undefined)?.name : undefined) ?? l.type
    const keepMeta = p.origin && p.origin.type === l.type ? (p.origin.metadata ?? {}) : {}
    const w = { type: l.type, widget_type: l.widgetType, reference, data, metadata: { ...keepMeta, name } }
    if (l.widgetType === 'feature') features.push(w)
    else questions.push(w)
  }
  const first = t.parts.find((p) => p.type !== 'passage') ?? t.parts[0]
  const notes = opts.answerKeyInNote
    ? t.parts
        .filter((p) => p.answerKey.trim())
        .map((p) => htmlToText(p.answerKey))
        .join('\n\n')
    : ''
  const o = (t.origin ?? {}) as Json
  return {
    reference: opts.keepReferences && isUuid(t.id) ? t.id : uid(),
    title: t.title || snippet(first?.stimulus ?? '', 60) || 'Oppgave',
    description: str(o.description),
    stimulus: first ? snippet(first.type === 'passage' ? first.stimulus : first.stimulus, 100) : '',
    workflow: Array.isArray(o.workflow) ? o.workflow : [],
    metadata: o.metadata ?? [],
    note: notes || str(o.note),
    source: str(o.source),
    definition: { widgets, template: 'dynamic' },
    status: 'published',
    questions,
    features,
    tags: o.tags ?? [],
    ...(o.labels !== undefined ? { labels: o.labels } : {})
  }
}

export function projectToWiseflow(project: Project, opts: WiseflowExportOptions = {}): Json {
  const now = opts.now ?? new Date()
  const meta: Json = {
    author_version: '4.8.1',
    date_created: Math.floor(now.getTime() / 1000),
    content: 'item'
  }
  if (opts.createdBy) meta.created_by = opts.createdBy
  return { data: project.tasks.map((t) => taskToItem(t, opts)), metadata: meta }
}

function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
}

// ---------------------------------------------------------------- import

export interface ImportResult {
  tasks: Task[]
  warnings: string[]
}

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || d)
const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

function answerKeyOf(d: Json): string {
  const meta = (d.metadata as Json | undefined) ?? {}
  return cleanEditorJunk(str(d.instructor_stimulus) || str(meta.author_comment) || str(meta.sample_answer))
}

/**
 * WISEflow's template with {{response}} for each blank → our text with
 * [[answer|wrong choices]]. Rich content (paragraphs, images, formulas,
 * tables) stays as HTML; a template without markup becomes plain text.
 */
function templateToText(template: string, slot: (k: number) => string[]): string {
  let i = 0
  const html = cleanEditorJunk(template)
    .replace(/<span[^>]*display:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')
    .trim()
  if (!looksLikeHtml(html)) return htmlToText(html.replace(/\{\{response\}\}/g, () => `[[${slot(i++).join('|')}]]`))
  return html.replace(/\{\{response\}\}/g, () => `[[${slot(i++).map(escapeHtml).join('|')}]]`)
}

function penaltyOf(d: Json): number | undefined {
  const v = d.validation as Json | undefined
  return v && typeof v.penalty === 'number' ? v.penalty : undefined
}

function scoreOf(d: Json): number {
  const v = (d.validation as Json | undefined) ?? {}
  if (typeof v.max_score === 'number') return v.max_score
  const vr = (v.valid_response as Json | undefined) ?? {}
  return num(vr.score, 1)
}

function validValue(d: Json): unknown[] {
  const v = (d.validation as Json | undefined) ?? {}
  const vr = (v.valid_response as Json | undefined) ?? {}
  return arr(vr.value)
}

function stripCountNote(stim: string): string {
  return stim.replace(/<p>\s*\(\d+ rette? svar\)\s*<\/p>\s*$/i, '').trim()
}

function imageFrom(d: Json, key = 'image'): ImageRef | null {
  const im = d[key] as Json | undefined
  if (!im) return null
  const src = str(im.src || im.source)
  if (!src) return null
  // Image labels keep the description in "title", drawings in "alt"
  return { src, width: num(im.width, 800), height: num(im.height, 600), alt: str(im.alt) || str(im.title) }
}

export function widgetToPart(w: Json, warnings: string[], title: string): Part {
  const type = str(w.type)
  const d = ((w.data as Json | undefined) ?? {}) as Json
  const origin = { type, data: d, ...(w.metadata && typeof w.metadata === 'object' ? { metadata: w.metadata as Json } : {}) }
  const base = { id: str(w.reference) || uid(), stimulus: cleanEditorJunk(str(d.stimulus)), answerKey: answerKeyOf(d), origin }
  switch (type) {
    case 'mcq': {
      const opts = arr<Json>(d.options)
      const correct = new Set(validValue(d).map(str))
      const part: McqPart = {
        ...base,
        type: 'mcq',
        stimulus: stripCountNote(base.stimulus),
        points: scoreOf(d),
        options: opts.map((o, i) => {
          const why = htmlToText(str(arr(((d.metadata as Json | undefined) ?? {}).distractor_rationale_response_level)[i]))
          return { id: uid(), text: cleanEditorJunk(str(o.label)), correct: correct.has(str(o.value)), ...(why ? { rationale: why } : {}) }
        }),
        shuffle: d.shuffle_options === true,
        announceCorrectCount: /\(\d+ rette? svar\)/i.test(base.stimulus)
      }
      return part
    }
    case 'longtextV2':
    case 'longtext':
    case 'shorttext':
    case 'plaintext':
    case 'formulaessayV2':
    case 'chemistryessayV2': {
      const t = type === 'formulaessayV2' ? 'mathessay' : type === 'chemistryessayV2' ? 'chemessay' : 'essay'
      const max = num(d.max_length, 0)
      const part: EssayPart = {
        ...base,
        type: t,
        points: num(((d.validation as Json) ?? {}).max_score, 1),
        maxWords: d.show_word_limit === 'off' || max >= 10000 ? 0 : max,
        // WISEflow leaves the word count out of formula essays unless it is switched on
        showWordCount: t === 'essay' ? d.show_word_count !== false : d.show_word_count === true
      }
      return part
    }
    case 'classification': {
      const ui = (d.ui_style as Json | undefined) ?? {}
      const items = arr(d.possible_responses).map((t) => ({ id: uid(), text: str(t) }))
      const columns = arr(ui.column_titles).map(str)
      const rows = arr(ui.row_titles).map(str)
      const value = validValue(d) as unknown[]
      const cellCount = Math.max(1, columns.length) * Math.max(1, rows.length)
      const cells: string[][] = Array.from({ length: cellCount }, (_, c) =>
        arr(value[c])
          .map((i) => items[num(i, -1)]?.id)
          .filter((x): x is string => !!x)
      )
      const part: ClassificationPart = {
        ...base,
        type: 'classification',
        points: scoreOf(d),
        columns,
        rows,
        items,
        cells,
        shuffle: d.shuffle_options === true
      }
      return part
    }
    case 'association': {
      // Matchliste → klassifisering with one row per prompt (the manual advises this)
      const prompts = arr(d.stimulus_list).map(str)
      const value = validValue(d).map(str)
      const responses = arr(d.possible_responses).map(str)
      const items = responses.map((t) => ({ id: uid(), text: t }))
      const byText = new Map(items.map((i) => [i.text, i.id]))
      warnings.push(`«${title}»: Matchliste er gjort om til Klassifisering, slik forfattermanualen anbefaler.`)
      const part: ClassificationPart = {
        ...base,
        type: 'classification',
        points: scoreOf(d),
        columns: ['Svar'],
        rows: prompts,
        items,
        cells: prompts.map((_, i) => (byText.get(value[i]) ? [byText.get(value[i])!] : [])),
        shuffle: true
      }
      return part
    }
    case 'sortlist': {
      const list = arr(d.list).map(str)
      const order = validValue(d).map((v) => num(v, 0))
      const items = list.map((t) => ({ id: uid(), text: t }))
      warnings.push(`«${title}»: Sorteringsliste er gjort om til Klassifisering, slik forfattermanualen anbefaler.`)
      const part: ClassificationPart = {
        ...base,
        type: 'classification',
        points: scoreOf(d),
        columns: ['Steg'],
        rows: order.map((_, i) => `${i + 1}.`),
        items,
        cells: order.map((idx) => (items[idx] ? [items[idx].id] : [])),
        shuffle: true
      }
      return part
    }
    case 'imageclozeassociationV2':
    case 'imageclozeassociation': {
      const value = validValue(d).map((v) => (Array.isArray(v) ? str(v[0]) : str(v)))
      const pool = arr(d.possible_responses).map(str)
      const containers = arr<Json>(d.response_containers).map((c, i) => ({
        id: uid(),
        x: num(c.x),
        y: num(c.y),
        w: parseFloat(str(c.width)) || 15,
        h: parseFloat(str(c.height)) || 10,
        answer: value[i] ?? '',
        choices: []
      }))
      const used = new Set(value)
      const part: ImageLabelPart = {
        ...base,
        type: 'imagelabel',
        variant: 'drag',
        points: scoreOf(d),
        image: imageFrom(d),
        imageDescription: '',
        containers,
        distractors: pool.filter((p) => !used.has(p)),
        shuffle: d.shuffle_options === true
      }
      return part
    }
    case 'imageclozetext': {
      const value = validValue(d).map(str)
      const containers = arr<Json>(d.response_positions).map((c, i) => ({
        id: uid(),
        x: num(c.x),
        y: num(c.y),
        w: 18,
        h: 8,
        answer: value[i] ?? '',
        choices: []
      }))
      const part: ImageLabelPart = {
        ...base,
        type: 'imagelabel',
        variant: 'text',
        points: scoreOf(d),
        image: imageFrom(d),
        imageDescription: '',
        containers,
        distractors: [],
        shuffle: false
      }
      return part
    }
    case 'clozedropdown': {
      const value = validValue(d).map(str)
      const choices = arr(d.possible_responses).map((c) => arr(c).map(str))
      const text = templateToText(str(d.template), (k) => {
        const answer = value[k] && value[k] !== 'null' ? value[k] : ''
        const wrong = (choices[k] ?? []).filter((c) => c !== answer)
        return [answer, ...wrong]
      })
      const part: ClozePart = {
        ...base,
        type: 'cloze',
        variant: 'dropdown',
        points: scoreOf(d),
        text,
        caseSensitive: false
      }
      if (value.some((v) => !v || v === 'null')) warnings.push(`«${title}»: rullgardinen mangler riktig svar i ett eller flere felt.`)
      return part
    }
    case 'imageclozedropdown': {
      const value = validValue(d).map(str)
      const choices = arr(d.possible_responses).map((c) => arr(c).map(str))
      const containers = arr<Json>(d.response_containers).map((c, i) => ({
        id: uid(),
        x: num(c.x),
        y: num(c.y),
        w: parseFloat(str(c.width)) || 15,
        h: parseFloat(str(c.height)) || 10,
        answer: value[i] ?? '',
        choices: (choices[i] ?? []).filter((x) => x !== value[i])
      }))
      const part: ImageLabelPart = {
        ...base,
        type: 'imagelabel',
        variant: 'dropdown',
        points: scoreOf(d),
        image: imageFrom(d),
        imageDescription: '',
        containers,
        distractors: [],
        shuffle: false
      }
      return part
    }
    case 'clozetext': {
      const answers = validValue(d).map(str)
      const part: ClozePart = {
        ...base,
        type: 'cloze',
        variant: 'text',
        points: scoreOf(d),
        text: templateToText(str(d.template), (k) => [answers[k] ?? '']),
        caseSensitive: d.case_sensitive === true
      }
      return part
    }
    case 'drawing': {
      const part: DrawingPart = {
        ...base,
        type: 'drawing',
        points: num(((d.validation as Json) ?? {}).max_score, 1),
        image: imageFrom(d),
        imageDescription: '',
        lineWidth: num(d.line_width, 5),
        lineColors: arr(d.line_color).length ? arr(d.line_color).map(str).map(rgbaToHex) : ['#1565c0']
      }
      return part
    }
    case 'fileupload': {
      const part: FileUploadPart = {
        ...base,
        type: 'fileupload',
        points: num(((d.validation as Json) ?? {}).max_score, 1),
        maxFiles: num(d.max_files, 1)
      }
      return part
    }
    case 'sharedpassage':
    case 'passage': {
      const part: PassagePart = {
        ...base,
        type: 'passage',
        points: 0,
        heading: str(d.heading),
        stimulus: cleanEditorJunk(str(d.content))
      }
      return part
    }
    default: {
      warnings.push(`«${title}»: Typen «${type}» kan ikke redigeres her, men blir med uendret ved eksport.`)
      const part: RawPart = {
        ...base,
        type: 'raw',
        points: scoreOf(d),
        widget: w,
        widgetType: str(w.widget_type) === 'feature' ? 'feature' : 'response',
        learnosityType: type
      }
      return part
    }
  }
}

function describeValidation(type: string, penalty: number, negative: boolean): string {
  const kind =
    type === 'exactMatch'
      ? 'nøyaktig treff'
      : type === 'partialMatchElement'
        ? 'delvis treff per svar'
        : type === 'partialMatch'
          ? 'delvis treff (WISEflows standard)'
          : 'delvis treff'
  const pen = penalty > 0 ? `minuspoeng ${penalty} per galt svar` : 'ingen minuspoeng'
  return `${kind}, ${pen}${negative ? ', og summen kan bli negativ' : ', laveste sum 0'}`
}

/** The program always follows the manual's scoring rules; say so when an imported task changes. */
function noteScoringChange(w: Json, part: Part, warnings: string[], title: string): void {
  const rule = scoringFor(part)
  if (!rule) return
  const v = ((w.data as Json | undefined)?.validation as Json | undefined) ?? {}
  const oldType = str(v.scoring_type) || 'exactMatch'
  const oldPenalty = penaltyOf(w.data as Json) ?? 0
  const oldNegative = v.allow_negative_scores === true
  if (oldType === rule.scoringType && oldPenalty === rule.penalty && !oldNegative) return
  warnings.push(
    `«${title}»: Poenggivningen følger nå reglene i forfattermanualen: ${describeValidation(rule.scoringType, rule.penalty, false)}. Før: ${describeValidation(oldType, oldPenalty, oldNegative)}.`
  )
}

export function wiseflowToTasks(json: unknown): ImportResult {
  const warnings: string[] = []
  const root = json as Json
  const items = Array.isArray(root) ? (root as Json[]) : arr<Json>(root?.data)
  if (!items.length) throw new Error('Fant ingen oppgaver i fila. Er det en eksport fra WISEflow?')
  const tasks: Task[] = []
  for (const item of items) {
    const title = str(item.title) || 'Oppgave'
    const all = [...arr<Json>(item.features), ...arr<Json>(item.questions)]
    const byRef = new Map(all.map((w) => [str(w.reference), w]))
    const order = arr<Json>((item.definition as Json | undefined)?.widgets).map((w) => str(w.reference))
    const ordered = order.map((r) => byRef.get(r)).filter((w): w is Json => !!w)
    for (const w of all) if (!ordered.includes(w)) ordered.push(w)
    const parts = ordered.map((w) => {
      const part = widgetToPart(w, warnings, title)
      noteScoringChange(w, part, warnings, title)
      return part
    })
    const m = title.match(/^(.+?)\s+-\s+/)
    // Item fields the program does not edit go back on export
    const origin: Json = {}
    for (const k of ['tags', 'labels', 'metadata', 'description', 'source', 'workflow', 'note']) if (item[k] !== undefined) origin[k] = item[k]
    tasks.push({ id: str(item.reference) || uid(), title, topic: m ? m[1] : '', parts, origin })
  }
  return { tasks, warnings }
}
