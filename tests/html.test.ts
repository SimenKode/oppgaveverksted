import { describe, expect, test } from 'vitest'
import { hasMath, looksLikeHtml, sanitizeHtml, toHtml } from '../src/shared/html'

describe('HTML as WISEflow keeps it', () => {
  test('recognises every tag Learnosity allows', () => {
    for (const t of ['<a href="https://x.no">x</a>', '<blockquote>x</blockquote>', '<math><mi>x</mi></math>', '<pre>x</pre>', '<hr>', '<h4>x</h4>'])
      expect(looksLikeHtml(t)).toBe(true)
    expect(looksLikeHtml('a < b og c > d')).toBe(false)
    expect(toHtml('<blockquote>Sitat</blockquote>')).toBe('<blockquote>Sitat</blockquote>')
  })

  test('keeps allowed markup and drops the rest', () => {
    const dirty =
      '<p style="color:red" class="MsoNormal" onclick="x()">Hei <b>fet</b> <i>kursiv</i> <font face="Arial">tekst</font></p>' +
      '<script>alert(1)</script><table border="1"><tr><td colspan="2" style="x">A</td></tr></table>' +
      '<a href="javascript:alert(1)">farlig</a> <a href="https://usn.no" target="_blank">trygg</a>' +
      '<img src="data:image/png;base64,AAA" alt="bilde" onerror="x()"><img src="file:///c:/x.png">'
    expect(sanitizeHtml(dirty)).toBe(
      '<p>Hei <strong>fet</strong> <em>kursiv</em> tekst</p><table><tr><td colspan="2">A</td></tr></table>' +
        '<a>farlig</a> <a href="https://usn.no" target="_blank">trygg</a><img src="data:image/png;base64,AAA" alt="bilde"><img>'
    )
  })

  test('keeps MathML and sub/sup', () => {
    expect(sanitizeHtml('H<sub>2</sub>O og x<sup>2</sup> <math display="block"><msup><mi>x</mi><mn>2</mn></msup></math>')).toBe(
      'H<sub>2</sub>O og x<sup>2</sup> <math display="block"><msup><mi>x</mi><mn>2</mn></msup></math>'
    )
  })

  test('finds formulas', () => {
    expect(hasMath('Løs \\(x^2 = 4\\)')).toBe(true)
    expect(hasMath('\\[ E = mc^2 \\]')).toBe(true)
    expect(hasMath('<math><mi>x</mi></math>')).toBe(true)
    expect(hasMath('pris (kr) [ca.]')).toBe(false)
  })
})
