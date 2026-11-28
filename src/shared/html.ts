// Small HTML helpers that work both in Node (tests, main) and the browser.

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Tags Learnosity (and so WISEflow) keeps in rich-text fields, from its
 * published HTML schema. MathML elements are allowed as well.
 */
export const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'code', 'col', 'colgroup', 'dd', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 'q', 'section', 'small', 'span', 'strong', 'sub',
  'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul'
])

const MATHML = /^(math|mi|mn|mo|ms|mtext|mspace|mrow|mfrac|msqrt|mroot|mstyle|merror|mpadded|mphantom|mfenced|menclose|msub|msup|msubsup|munder|mover|munderover|mmultiscripts|mtable|mtr|mtd|mlabeledtr|semantics|annotation|annotation-xml)$/

/** Attributes kept per tag; everything else (event handlers, unknown classes) is dropped */
const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'title', 'target', 'class'],
  img: ['src', 'alt', 'width', 'height', 'title'],
  span: ['style', 'class'],
  table: ['class'],
  td: ['colspan', 'rowspan', 'style'],
  th: ['colspan', 'rowspan', 'scope', 'style'],
  col: ['span'],
  colgroup: ['span'],
  ol: ['start', 'type'],
  math: ['display', 'xmlns']
}
for (const t of ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote']) ALLOWED_ATTRS[t] = ['style']

/**
 * Classes WISEflow's editor writes and needs back: table style, file
 * resources (a link to a file uploaded in WISEflow) and Learnosity features
 * such as pop-ups.
 */
const ALLOWED_CLASSES = new Set(['table', 'resource', 'learnosity-feature', 'lrn_cke_resourcewidget_a'])

/** Inline styles WISEflow's toolbar writes: text colour and size on spans, alignment on blocks */
const SPAN_STYLES = new Set(['color', 'font-size'])
const BLOCK_STYLES = new Set(['text-align'])
const SAFE_STYLE_VALUE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z-]+|\d+(\.\d+)?(px|pt|em|rem|%))$/i

/** Only the declarations WISEflow uses, written the way its editor writes them ("color:#ff0000;") */
export function cleanStyle(style: string, tag: string): string {
  const allowed = tag === 'span' ? SPAN_STYLES : BLOCK_STYLES
  const out: string[] = []
  for (const decl of decodeEntities(style).split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const prop = decl.slice(0, i).trim().toLowerCase()
    let value = decl.slice(i + 1).trim()
    if (!allowed.has(prop) || !SAFE_STYLE_VALUE.test(value)) continue
    if (prop === 'color') value = rgbToHex(value)
    out.push(`${prop}:${value};`)
  }
  return out.join('')
}

function rgbToHex(v: string): string {
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*1(?:\.0*)?\s*)?\)$/i.exec(v)
  if (!m) return v
  return '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('')
}

export function looksLikeHtml(s: string): boolean {
  const re = /<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi
  for (const m of s.matchAll(re)) {
    const t = m[1].toLowerCase()
    if (ALLOWED_TAGS.has(t) || MATHML.test(t)) return true
  }
  return false
}

/** Formulas Learnosity renders with MathJax: \( \), \[ \] or MathML */
export function hasMath(s: string): boolean {
  return /\\\(|\\\[|<math\b/i.test(s)
}

function safeUrl(u: string, tag: string): string | null {
  const v = u.trim()
  if (/^(https?:|mailto:)/i.test(v)) return v
  if (tag === 'img' && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(v)) return v
  return null
}

const ATTR_RE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g

/** Attributes of one start tag, names in lower case and values as written (still entity-encoded) */
export function parseAttrs(rest: string): [string, string][] {
  return [...rest.matchAll(ATTR_RE)].map((a) => [a[1].toLowerCase(), a[3] ?? a[4] ?? a[5] ?? ''])
}

/**
 * Keep only markup WISEflow keeps: allowed tags with a few attributes. Other
 * tags are removed but their text stays; scripts and styles go entirely.
 * WISEflow's own markup (text colour, alignment, file resources, pop-ups)
 * survives, so text pasted from WISEflow keeps it. Works without a DOM, so it
 * runs in tests and in the main process too.
 */
export function sanitizeHtml(html: string): string {
  let s = (html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|noscript|template|head|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|style|iframe|object|embed|meta|link|base|o:p|xml)\b[^>]*>/gi, '')
  s = s.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_m, close: string, rawTag: string, rest: string) => {
    const tag = rawTag.toLowerCase()
    if (tag === 'b') return `<${close}strong>`
    if (tag === 'i') return `<${close}em>`
    if (!ALLOWED_TAGS.has(tag) && !MATHML.test(tag)) return ''
    if (close) return `</${tag}>`
    const keep = ALLOWED_ATTRS[tag] ?? []
    const all = parseAttrs(rest)
    const classes = (all.find(([n]) => n === 'class')?.[1] ?? '').split(/\s+/).filter((c) => ALLOWED_CLASSES.has(c))
    // Pop-ups and file resources keep their data-* attributes; WISEflow needs them
    const widget = tag === 'span' && (classes.includes('learnosity-feature') || classes.includes('resource'))
    const attrs: string[] = []
    for (const [name, raw] of all) {
      let value = raw
      if (name.startsWith('data-')) {
        if (!widget || !/^data-[a-z0-9_-]+$/.test(name)) continue
      } else if (!keep.includes(name)) continue
      if (name === 'href' || name === 'src') {
        const ok = safeUrl(value, tag)
        if (!ok) continue
        value = ok
      } else if (name === 'style') {
        value = cleanStyle(value, tag)
        if (!value) continue
      } else if (name === 'class') {
        if (!classes.length) continue
        value = classes.join(' ')
      } else if (name === 'target') {
        if (value !== '_blank') continue
      }
      attrs.push(`${name}="${value.replace(/"/g, '&quot;')}"`)
    }
    return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`
  })
  return s.trim()
}

/**
 * Leftovers from WISEflow's editor (CKEditor) that carry nothing: selection
 * bookmarks, empty spans holding a zero-width space, and the text WISEflow
 * writes where it could not draw a feature. Run on every field the program
 * edits when a WISEflow export is opened.
 */
export function cleanEditorJunk(html: string): string {
  if (!html) return html
  return html
    .replace(/<span\b[^>]*\bid=["']cke_bm_[^"']*["'][^>]*>(?:&nbsp;|\u00a0|\s)*<\/span>/gi, '')
    .replace(/<span>(?:\u200b|&#8203;|&#x200b;|&ZeroWidthSpace;)*<\/span>/gi, '')
    .replace(/<div class=["']lrn_clearfix["']>\s*Unknown Feature type\s*<\/div>/gi, '')
}

/**
 * Inline styles cut down to what WISEflow writes (see cleanStyle). The
 * browser's editor adds sizes and fonts when lines are joined; those go.
 */
export function normalizeStyles(html: string): string {
  if (!html || !/\sstyle=/i.test(html)) return html
  return html.replace(/<([a-zA-Z][a-zA-Z0-9]*)(\s[^>]*?)?\sstyle=(["'])([^"']*)\3([^>]*)>/g, (_m, tag: string, before = '', _q, style: string, after: string) => {
    const t = tag.toLowerCase()
    const clean = ALLOWED_ATTRS[t]?.includes('style') ? cleanStyle(style, t) : ''
    return `<${tag}${before}${clean ? ` style="${clean}"` : ''}${after}>`
  })
}

export interface Popup {
  /** The text the candidate clicks */
  text: string
  /** What opens, as plain text */
  content: string
}

/** A WISEflow pop-up from the attributes of its <span class="learnosity-feature" data-type="popup"> */
export function popupFrom(attrs: [string, string][]): Popup | null {
  const get = (n: string) => decodeEntities(attrs.find(([k]) => k === n)?.[1] ?? '')
  if (get('data-type') !== 'popup') return null
  return { text: get('data-display_text'), content: htmlToText(get('data-content')) }
}

const FEATURE_RE = /<span\b([^>]*\blearnosity-feature\b[^>]*)>([\s\S]*?)<\/span>/gi

/**
 * WISEflow features written as plain HTML, for places that are not WISEflow
 * (Canvas, Word, Copilot): a pop-up becomes its text with the content in
 * brackets, and an empty feature disappears.
 */
export function flattenFeatures(html: string): string {
  if (!html || !/learnosity-feature/.test(html)) return html
  return html.replace(FEATURE_RE, (_m, rest: string, inner: string) => {
    const pop = popupFrom(parseAttrs(rest))
    if (!pop) return inner
    const content = pop.content ? ` (${escapeHtml(pop.content)})` : ''
    return `<em>${escapeHtml(pop.text || 'Popup')}</em>${content}`
  })
}

/** Plain text (with blank lines as paragraphs) → simple HTML. HTML passes through. */
export function toHtml(s: string): string {
  const t = (s ?? '').trim()
  if (!t) return ''
  if (looksLikeHtml(t)) return t
  return t
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('\n')
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  shy: '',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  aring: 'å',
  Aring: 'Å',
  oslash: 'ø',
  Oslash: 'Ø',
  aelig: 'æ',
  AElig: 'Æ',
  times: '×',
  middot: '·',
  deg: '°'
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e] ?? m
  })
}

/** HTML → readable plain text (keeps paragraph and list structure) */
export function htmlToText(html: string): string {
  if (!html) return ''
  let s = flattenFeatures(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<span[^>]*display:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/gi, (_m, alt: string) => (alt ? `[bilde: ${alt}]` : '[bilde]'))
    .replace(/<img[^>]*>/gi, '[bilde]')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h\d|li|tr|table|ul|ol)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
  s = decodeEntities(s)
  return s
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** First n characters of the plain text, for titles and the WISEflow item stimulus field */
export function snippet(html: string, n = 100): string {
  const t = htmlToText(html).replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n) : t
}
