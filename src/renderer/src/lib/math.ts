// Formulas in the window: LaTeX between \( \) or \[ \], drawn with KaTeX the
// way WISEflow draws them with MathJax. Only text between tags is touched.
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { decodeEntities } from '@shared/html'

export function renderLatex(latex: string, display: boolean): string {
  return katex.renderToString(latex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' })
}

/** HTML with every \( \) and \[ \] formula replaced by KaTeX markup */
export function renderMathInHtml(html: string): string {
  if (!/\\\(|\\\[/.test(html)) return html
  return html
    .split(/(<[^>]+>)/)
    .map((part) =>
      part.startsWith('<')
        ? part
        : part.replace(/\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (_m, block?: string, inline?: string) =>
            renderLatex(decodeEntities(block ?? inline ?? ''), block !== undefined)
          )
    )
    .join('')
}
