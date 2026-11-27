// Small HTML helpers that work both in Node (tests, main) and the browser.

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function looksLikeHtml(s: string): boolean {
  return /<\/?(p|br|strong|em|b|i|u|ul|ol|li|table|tr|td|th|img|span|div|sub|sup|h\d)\b/i.test(s)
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
