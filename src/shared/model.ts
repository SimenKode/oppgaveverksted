import { decodeEntities, looksLikeHtml, toHtml } from './html'

// Core data model. Everything the program edits lives in a Project.
// A Task is what WISEflow calls a section (one Learnosity item); it holds one
// or more parts (questions, or a passage). Canvas gets one question per part.

export type QuestionType =
  | 'mcq'
  | 'essay'
  | 'mathessay'
  | 'chemessay'
  | 'classification'
  | 'imagelabel'
  | 'cloze'
  | 'drawing'
  | 'fileupload'
  | 'passage'
  | 'raw'

/** Names the lecturer sees. Same word everywhere in the program. */
export const TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Flervalg',
  essay: 'Essay',
  mathessay: 'Matematisk essay',
  chemessay: 'Kjemisk essay',
  classification: 'Klassifisering',
  imagelabel: 'Merkelappbilde',
  cloze: 'Fyll inn tekst',
  drawing: 'Tegning',
  fileupload: 'Filopplasting',
  passage: 'Passasje',
  raw: 'Annen WISEflow-type'
}

/** Types offered when the lecturer orders new tasks or adds a part. */
export const CREATABLE_TYPES: QuestionType[] = [
  'mcq',
  'essay',
  'mathessay',
  'chemessay',
  'classification',
  'cloze',
  'imagelabel',
  'drawing',
  'fileupload',
  'passage'
]

/** Types that are scored automatically (self-correcting). */
export const AUTO_SCORED: QuestionType[] = ['mcq', 'classification', 'imagelabel', 'cloze']

export interface ImageRef {
  /** data: URL (embedded) or https URL */
  src: string
  width: number
  height: number
  alt: string
}

interface PartBase {
  id: string
  type: QuestionType
  /** Question text, simple HTML (p, strong, em, u, ul, ol, li, br, img, table) */
  stimulus: string
  /** Max points. Passage has 0. */
  points: number
  /**
   * Answer key / marking guide. Goes to WISEflow's "Kommentar for forfattere",
   * never to the field candidates see after the exam.
   */
  answerKey: string
  /** Penalty override for auto-scored types; undefined = follow the scoring rules */
  penalty?: number
  /**
   * The Learnosity widget this part was imported from. Fields the program does
   * not edit (stimulus_review, metadata, layout settings) go back unchanged.
   */
  origin?: WidgetOrigin
}

export interface WidgetOrigin {
  type: string
  data: Record<string, unknown>
  metadata?: Record<string, unknown>
}

export interface McqOption {
  id: string
  text: string
  correct: boolean
  /** Why this option is right or wrong; only for the author and quality check */
  rationale?: string
}

export interface McqPart extends PartBase {
  type: 'mcq'
  options: McqOption[]
  shuffle: boolean
  /** Append "(n rette svar)" to the question text on export */
  announceCorrectCount: boolean
}

export interface EssayPart extends PartBase {
  type: 'essay' | 'mathessay' | 'chemessay'
  /** Word limit. 0 = no limit shown. */
  maxWords: number
  showWordCount: boolean
}

export interface ClassificationItem {
  id: string
  text: string
}

export interface ClassificationPart extends PartBase {
  type: 'classification'
  columns: string[]
  /** Row titles; empty = a single untitled row */
  rows: string[]
  items: ClassificationItem[]
  /** cells[row * columns.length + col] = ids of items that belong there. Items in no cell are distractors. */
  cells: string[][]
  shuffle: boolean
}

export interface LabelContainer {
  id: string
  /** Position and size in percent of the image */
  x: number
  y: number
  w: number
  h: number
  answer: string
  /** Only for the drop-down variant: the choices in this box (answer included) */
  choices: string[]
}

export interface ImageLabelPart extends PartBase {
  type: 'imagelabel'
  /** drag = dra og slipp, dropdown = rullgardin, text = kandidaten skriver svaret */
  variant: 'drag' | 'dropdown' | 'text'
  image: ImageRef | null
  /** What the image should show, when it does not exist yet (from Copilot) */
  imageDescription: string
  containers: LabelContainer[]
  /** Drag variant: extra wrong labels besides the container answers */
  distractors: string[]
  shuffle: boolean
}

export interface ClozePart extends PartBase {
  type: 'cloze'
  /** text = kandidaten skriver, dropdown = rullgardin i teksten */
  variant: 'text' | 'dropdown'
  /**
   * Text where each blank is written [[answer]]. For the drop-down variant the
   * wrong choices follow the answer: [[right|wrong 1|wrong 2]]. Plain text, or
   * HTML like the question text (WISEflow's template is rich text with
   * paragraphs, images, formulas and tables); inside HTML the answers are
   * entity-encoded.
   */
  text: string
  caseSensitive: boolean
}

export interface DrawingPart extends PartBase {
  type: 'drawing'
  image: ImageRef | null
  imageDescription: string
  lineWidth: number
  lineColors: string[]
}

export interface FileUploadPart extends PartBase {
  type: 'fileupload'
  maxFiles: number
}

export interface PassagePart extends PartBase {
  type: 'passage'
  heading: string
  /** HTML content (stimulus is unused for passages) */
}

/** A WISEflow widget the program cannot edit; kept unchanged for export. */
export interface RawPart extends PartBase {
  type: 'raw'
  widget: unknown
  widgetType: 'response' | 'feature'
  learnosityType: string
}

export type Part =
  | McqPart
  | EssayPart
  | ClassificationPart
  | ImageLabelPart
  | ClozePart
  | DrawingPart
  | FileUploadPart
  | PassagePart
  | RawPart

export interface Task {
  id: string
  title: string
  /** Topic, used for WISEflow titles ("Tema - ...") and tags */
  topic: string
  parts: Part[]
  /** Item fields from a WISEflow import that the program does not edit (tags, metadata, description) */
  origin?: Record<string, unknown>
}

export type SourceKind = 'url' | 'file'
export type SourceRole = 'course' | 'syllabus'

export interface Source {
  id: string
  role: SourceRole
  kind: SourceKind
  /** URL or absolute file path */
  location: string
  label: string
  /** Extracted text (what goes into the prompt) */
  text: string
  status: 'new' | 'reading' | 'ready' | 'error'
  error?: string
  /** Include in prompts */
  include: boolean
  /** Local copy of a linked document (PDF etc.), so it can be attached in Copilot */
  file?: string
  /**
   * 'text': the extracted text is pasted into the prompt.
   * 'attach': the lecturer attaches the file in Copilot; the prompt only names it.
   */
  mode: 'text' | 'attach'
}

export type BloomLevel = 'huske' | 'forstå' | 'anvende' | 'analysere' | 'vurdere' | 'skape'
export type Difficulty = 'lett' | 'middels' | 'vanskelig' | 'blandet'

export interface TypeOrder {
  type: QuestionType
  count: number
  points: number
}

export interface FreeOrder {
  /** Tasks the finished quiz should have in total */
  taskCount: number
  /** Points the finished quiz should give in total */
  totalPoints: number
  /** Types Copilot may choose between */
  allowedTypes: QuestionType[]
  /** How many of the tasks should be composite (passage + parts a, b, c) */
  compositeCount: number
}

export interface Order {
  /**
   * 'types': exact number of each type with fixed points.
   * 'free': total tasks and points; Copilot chooses a varied mix.
   */
  mode: 'types' | 'free'
  /** How many of each type */
  types: TypeOrder[]
  free: FreeOrder
  levels: BloomLevel[]
  difficulty: Difficulty
  language: 'bokmål' | 'nynorsk' | 'engelsk'
  /** Flervalg: wrong options per correct answers. "n+5" rule = 5 */
  wrongOptionsExtra: number
  /** How many correct answers in multiple choice: 'en' | 'flere' | 'blandet' */
  correctAnswers: 'en' | 'flere' | 'blandet'
  announceCorrectCount: boolean
  distractorQuality: string
  focus: string
  audience: string
  extra: string
  essayMaxWords: number
}

/** Remarks of one kind from Copilot: what is wrong, and what to do about it */
export interface ReviewNotes {
  issues: string[]
  suggestions: string[]
}

/** Academic approval of one task (its own Copilot conversation) */
export type Approval = 'godkjent' | 'merknader' | 'ikke_godkjent'

export const APPROVAL_LABELS: Record<Approval, string> = {
  godkjent: 'Faglig godkjent',
  merknader: 'Godkjent med merknader',
  ikke_godkjent: 'Ikke faglig godkjent'
}

export interface ReviewItem {
  /** Task id this feedback is about, or '' for general */
  taskId: string
  taskNumber: number
  title: string
  severity: 'ok' | 'mindre' | 'alvorlig'
  /** Faglige merknader: faglig innhold, korrekthet, fasit */
  academic?: ReviewNotes
  /** Oppgavestrukturelle merknader: oppgavetype, gale alternativer, formulering, poeng, oppsett i WISEflow */
  structural?: ReviewNotes
  /** Remarks without a kind (older checks, or when Copilot did not sort them) */
  issues: string[]
  suggestions: string[]
  /** A revised task from Copilot, if it suggested one */
  revised?: Task
  /** Set by an academic approval */
  approval?: Approval
  /** Fingerprint of the task when it was approved; another value means it changed since */
  approvalKey?: string
  /** What Copilot changed the last time it revised the task */
  changes?: { academic: string[]; structural: string[] }
}

export interface Review {
  createdAt: string
  summary: string
  overall: string
  items: ReviewItem[]
}

export interface Project {
  format: 'oppgaveverksted'
  version: 1
  title: string
  courseCode: string
  semester: string
  tasks: Task[]
  sources: Source[]
  order: Order
  review: Review | null
}

export const emptyOrder = (): Order => ({
  mode: 'types',
  free: {
    taskCount: 15,
    totalPoints: 25,
    allowedTypes: ['mcq', 'classification', 'cloze', 'essay', 'mathessay', 'drawing', 'passage'],
    compositeCount: 3
  },
  types: [
    { type: 'mcq', count: 5, points: 1 },
    { type: 'classification', count: 1, points: 1 },
    { type: 'essay', count: 2, points: 2 }
  ],
  levels: ['forstå', 'anvende'],
  difficulty: 'middels',
  language: 'bokmål',
  wrongOptionsExtra: 5,
  correctAnswers: 'blandet',
  announceCorrectCount: true,
  distractorQuality:
    'Gale alternativer skal være troverdige for en student som ikke kan stoffet: bygg dem på vanlige misforståelser, og la dem ha samme lengde, form og fagspråk som de riktige.',
  focus: '',
  audience: 'Studenter på bachelornivå',
  extra: '',
  essayMaxWords: 150
})

export const emptyProject = (): Project => ({
  format: 'oppgaveverksted',
  version: 1,
  title: 'Ny prøve',
  courseCode: '',
  semester: '',
  tasks: [],
  sources: [],
  order: emptyOrder(),
  review: null
})

export function uid(): string {
  const c = globalThis.crypto
  if (c && 'randomUUID' in c) return c.randomUUID()
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/** A fresh part of the given type with sensible defaults */
export function newPart(type: QuestionType, points?: number): Part {
  const base = { id: uid(), stimulus: '', answerKey: '' }
  switch (type) {
    case 'mcq':
      return {
        ...base,
        type,
        points: points ?? 1,
        options: [
          { id: uid(), text: '', correct: true },
          ...Array.from({ length: 5 }, () => ({ id: uid(), text: '', correct: false }))
        ],
        shuffle: true,
        announceCorrectCount: true
      }
    case 'essay':
      return { ...base, type, points: points ?? 2, maxWords: 150, showWordCount: true }
    case 'mathessay':
    case 'chemessay':
      return { ...base, type, points: points ?? 2, maxWords: 0, showWordCount: false }
    case 'classification':
      return {
        ...base,
        type,
        points: points ?? 1,
        columns: ['Kategori A', 'Kategori B'],
        rows: [],
        items: [],
        cells: [[], []],
        shuffle: true
      }
    case 'imagelabel':
      return {
        ...base,
        type,
        points: points ?? 1,
        variant: 'drag',
        image: null,
        imageDescription: '',
        containers: [],
        distractors: [],
        shuffle: true
      }
    case 'cloze':
      return { ...base, type, points: points ?? 1, variant: 'text', text: '', caseSensitive: false }
    case 'drawing':
      return {
        ...base,
        type,
        points: points ?? 1,
        image: null,
        imageDescription: '',
        lineWidth: 5,
        lineColors: ['#1565c0']
      }
    case 'fileupload':
      return { ...base, type, points: points ?? 1, maxFiles: 1 }
    case 'passage':
      return { ...base, type, points: 0, heading: 'Oppgaveinformasjon' }
    case 'raw':
      return { ...base, type, points: points ?? 0, widget: {}, widgetType: 'response', learnosityType: '' }
  }
}

export function newTask(type: QuestionType = 'mcq', title = ''): Task {
  return { id: uid(), title, topic: '', parts: [newPart(type)] }
}

export function taskPoints(t: Task): number {
  return t.parts.reduce((s, p) => s + (p.type === 'passage' ? 0 : p.points || 0), 0)
}

export function projectPoints(p: Project): number {
  return p.tasks.reduce((s, t) => s + taskPoints(t), 0)
}

/** Each blank in cloze text: the answer, and the wrong choices after "|" */
export function clozeSlots(text: string): { answer: string; choices: string[] }[] {
  const html = looksLikeHtml(text)
  return [...text.matchAll(/\[\[([\s\S]+?)\]\]/g)].map((m) => {
    // In HTML the answer may hold markup the editor added, and entities
    const inner = html ? decodeEntities(m[1].replace(/<[^>]*>/g, '')).replace(/\u00a0/g, ' ') : m[1]
    const [answer, ...rest] = inner.split('|').map((x) => x.trim())
    return { answer: answer ?? '', choices: rest.filter(Boolean) }
  })
}

/** The answers of the blanks in cloze text */
export function clozeBlanks(text: string): string[] {
  return clozeSlots(text).map((s) => s.answer)
}

/** Cloze text with blanks replaced, e.g. by "{{response}}" */
export function clozeTemplate(text: string, replacement = '{{response}}'): string {
  return text.replace(/\[\[([\s\S]+?)\]\]/g, replacement)
}

/** Answers for every container of an image-label part, plus distractors (drag pool) */
export function labelPool(p: ImageLabelPart): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of [...p.containers.map((c) => c.answer), ...p.distractors]) {
    const k = t.trim()
    if (k && !seen.has(k)) {
      seen.add(k)
      out.push(k)
    }
  }
  return out
}

export function correctCount(p: McqPart): number {
  return p.options.filter((o) => o.correct).length
}

/** Question text with "(n rette svar)" appended when the part asks for it */
export function mcqStimulus(p: McqPart): string {
  if (!p.announceCorrectCount) return p.stimulus
  const n = correctCount(p)
  const note = n === 1 ? '(1 rett svar)' : `(${n} rette svar)`
  if (p.stimulus.includes(note)) return toHtml(p.stimulus)
  return `${toHtml(p.stimulus)}<p>${note}</p>`
}
