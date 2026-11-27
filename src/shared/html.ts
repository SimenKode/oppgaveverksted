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

/** Attributes kept per tag; everything else (style, class, event handlers) is dropped */
const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'width', 'height', 'title'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan', 'scope'],
  col: ['span'],
  colgroup: ['span'],
  ol: ['start', 'type'],
  math: ['display', 'xmlns']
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

/**
 * Keep only markup WISEflow keeps: allowed tags with a few attributes. Other
 * tags are removed but their text stays; scripts and styles go entirely.
 * Works without a DOM, so it runs in tests and in the main process too.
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
    const attrs: string[] = []
    for (const a of rest.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      const name = a[1].toLowerCase()
      if (!keep.includes(name)) continue
      let value = a[3] ?? a[4] ?? a[5] ?? ''
      if (name === 'href' || name === 'src') {
        const ok = safeUrl(value, tag)
        if (!ok) continue
        value = ok
      }
      attrs.push(`${name}="${value.replace(/"/g, '&quot;')}"`)
    }
    return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`
  })
  return s.trim()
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
  let s = html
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
