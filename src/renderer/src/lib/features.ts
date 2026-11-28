// WISEflow features inside rich text: pop-ups (<span class="learnosity-feature"
// data-type="popup" ...>) and file resources (<span class="resource"><a>).
// The program cannot edit them, so they are shown as locked chips in the
// editor and drawn readably in the reading view. The stored HTML stays
// exactly as WISEflow wrote it.
import { decodeEntities, escapeHtml, htmlToText, parseAttrs } from '@shared/html'

const LOCK = ' contenteditable="false" title="'
const FEATURE_START = /<span\b([^>]*\b(?:learnosity-feature|resource)\b[^>]*)>/gi

function chipTitle(rest: string, editing: boolean): string | null {
  const attrs = parseAttrs(rest)
  const cls = attrs.find(([n]) => n === 'class')?.[1] ?? ''
  const get = (n: string) => decodeEntities(attrs.find(([k]) => k === n)?.[1] ?? '')
  if (/\bresource\b/.test(cls)) return editing ? 'Fil fra WISEflow. Kan ikke endres her, men blir med tilbake til WISEflow.' : 'Fil i WISEflow'
  if (get('data-type') === 'popup') {
    const content = htmlToText(get('data-content'))
    return editing ? `Popup fra WISEflow: ${content}. Kan ikke endres her, men blir med tilbake til WISEflow.` : content
  }
  return null
}

/** HTML for the editable field: features become locked chips */
export function forEditing(html: string): string {
  if (!/learnosity-feature|class="resource/.test(html)) return html
  return html.replace(FEATURE_START, (m, rest: string) => {
    const title = chipTitle(rest, true)
    return title === null ? m : `<span${LOCK}${escapeHtml(title)}"${rest}>`
  })
}

/** Back from the editable field: exactly the markup WISEflow wrote */
export function fromEditing(html: string): string {
  if (!html.includes(LOCK)) return html
  return html.replace(/<span contenteditable="false" title="[^"]*"/g, '<span')
}

/** HTML for the reading view: pop-ups get their content as a tooltip */
export function forDisplay(html: string): string {
  if (!/learnosity-feature/.test(html)) return html
  return html.replace(FEATURE_START, (m, rest: string) => {
    const title = chipTitle(rest, false)
    return title === null || /\bresource\b/.test(rest) ? m : `<span tabindex="0" title="${escapeHtml(title)}"${rest}>`
  })
}
