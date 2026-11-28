import { describe, expect, test } from 'vitest'
import { projectToWiseflow, wiseflowToTasks } from '../src/shared/formats/wiseflow'
import { projectToQti } from '../src/shared/formats/qti'
import { projectToDocx } from '../src/shared/formats/docx'
import { cleanEditorJunk, flattenFeatures, htmlToText, normalizeStyles, sanitizeHtml } from '../src/shared/html'
import { clozeSlots, emptyProject, type ClozePart, type DrawingPart, type ImageLabelPart, type PassagePart } from '../src/shared/model'
import { POPUP, RESOURCE, RICH, richExport } from './fixture-wiseflow-rich'

type J = any

const imported = () => wiseflowToTasks(richExport())
const roundTrip = () => {
  const { tasks } = imported()
  return projectToWiseflow({ ...emptyProject(), tasks }) as J
}
const widget = (out: J, i: number, k = 0) => [...out.data[i].features, ...out.data[i].questions][k]

describe('rich WISEflow text survives import', () => {
  test('CKEditor leftovers are washed away, content stays', () => {
    const t = imported().tasks
    const stim = t[0].parts[0].stimulus
    expect(stim).not.toContain('cke_bm_')
    expect(stim).not.toContain('​')
    expect(stim).not.toContain('Unknown Feature type')
    expect(stim).toContain('<span style="color:#1f6feb;">Farget tekst</span>')
    expect(stim).toContain('<table class="table">')
    expect(stim).toContain(RESOURCE)
    expect(stim).toContain(POPUP)
    expect(stim).toContain('\\(\\frac{Q}{A} = v\\)')
    expect(t[0].parts[0].answerKey).not.toContain('cke_bm_')
    expect((t[3].parts[0] as PassagePart).stimulus).toContain(POPUP)
  })

  test('images keep their description, wherever WISEflow put it', () => {
    const t = imported().tasks
    expect((t[0].parts[0] as ImageLabelPart).image).toMatchObject({ alt: 'Kart over nedbørfeltet', width: 545, height: 340 })
    expect((t[1].parts[0] as DrawingPart).image).toMatchObject({ alt: 'Grunnriss', src: 'https://assets.example.org/author-assets/images/cccc-3' })
  })

  test('the drop-down template stays rich text with its blanks', () => {
    const p = imported().tasks[5].parts[0] as ClozePart
    expect(p.text).toContain('[[grus|sand|leire]]')
    expect(p.text).toContain('[[høy|lav]]')
    expect(p.text).toContain('<img alt="Snitt"')
    expect(p.text).toContain('<blockquote>')
    expect(p.text).not.toContain('cke_bm_')
    expect(clozeSlots(p.text)).toEqual([
      { answer: 'grus', choices: ['sand', 'leire'] },
      { answer: 'høy', choices: ['lav'] }
    ])
  })
})

describe('rich WISEflow content comes back on export', () => {
  const out = roundTrip()

  test('every field of every widget comes back', () => {
    const src = richExport()
    src.data.forEach((it, i) => {
      const before = [...it.features, ...it.questions] as J[]
      before.forEach((w, k) => {
        const after = widget(out, i, k)
        expect(after.type).toBe(w.type)
        expect(Object.keys(after.data).sort()).toEqual(Object.keys(w.data).sort())
        expect(after.metadata.name).toBe(w.metadata.name)
      })
      expect(out.data[i].labels).toEqual([])
    })
  })

  test('the program follows the manual for scoring, everything else is as WISEflow had it', () => {
    const label = widget(out, 0).data
    expect(label.validation).toMatchObject({ allow_negative_scores: false, valid_response: { value: ['skog', 'myr'] } })
    expect(label.response_container).toEqual({ pointer: 'right' })
    expect(label.aria_labels).toEqual(['Felt øverst', 'Felt nederst'])
    expect(label.image).toMatchObject({ src: 'https://assets.example.org/author-assets/images/bbbb-2', title: 'Kart over nedbørfeltet' })
    expect(label.possible_responses).toEqual(['[Valg A]', '[Valg B]'])
    expect(label.stimulus_review).toBe('Veiledning')
    expect(label.stimulus).toContain(POPUP)
    expect(label.stimulus).toContain(RESOURCE)
    expect(label.is_math).toBe(true)
  })

  test('drawing, file upload, passage and essays keep their settings', () => {
    const draw = widget(out, 1).data
    expect(draw.image).toEqual({ source: 'https://assets.example.org/author-assets/images/cccc-3', alt: 'Grunnriss', width: 1024, height: 682 })
    expect(draw.line_color).toEqual(['rgba(0, 116, 217, 1)', 'rgba(232, 180, 41, 1)'])
    expect(widget(out, 2).data.symbols).toEqual(['chemistry', 'qwerty'])
    const pass = widget(out, 3, 0).data
    expect(pass.metadata).toEqual({ lexile: 'Lexile', flesch_kincaid: 'Flesch-Kincaid' })
    expect(pass.instructor_stimulus).toBe('<p>Til sensor</p>')
    const file = widget(out, 3, 1).data
    expect(file).toMatchObject({ photo_capture: true, max_files: 2 })
    expect(file.instructor_stimulus).toContain('<img alt=""')
    const math = widget(out, 4).data
    expect(math.symbols).toEqual(['algebra', 'units_si'])
    expect(math.metadata.distractor_rationale).toBe('<p>Vanlig feil: glemmer enheten</p>')
  })

  test('the drop-down template goes back as HTML with {{response}}', () => {
    const d = widget(out, 5).data
    expect(d.template.match(/\{\{response\}\}/g)).toHaveLength(2)
    expect(d.template).toContain('<img alt="Snitt"')
    expect(d.template).toContain(RESOURCE)
    expect(d.template).not.toContain('[[')
    expect(d.possible_responses).toEqual([
      ['grus', 'sand', 'leire'],
      ['høy', 'lav']
    ])
    expect(d.validation.valid_response.value).toEqual(['grus', 'høy'])
    expect(d.metadata.distractor_rationale).toBe('<p>Leire har små porer</p>')
    expect(d.shuffle_options).toBe(true)
    expect(d.response_container).toEqual({ pointer: 'left' })
  })

  test('a lecturer edit in the template keeps the rich content', () => {
    const { tasks } = imported()
    const p = tasks[5].parts[0] as ClozePart
    p.text = p.text.replace('[[høy|lav]]', '[[svært høy|lav|middels]]')
    const d = widget(projectToWiseflow({ ...emptyProject(), tasks }) as J, 5).data
    expect(d.validation.valid_response.value).toEqual(['grus', 'svært høy'])
    expect(d.possible_responses[1]).toEqual(['svært høy', 'lav', 'middels'])
    expect(d.template).toContain('<table class="table">')
  })

  test('a typed cloze answer with special characters is encoded in HTML and plain in the key', () => {
    const { tasks } = imported()
    const p = tasks[5].parts[0] as ClozePart
    p.text = p.text.replace('[[høy|lav]]', '[[a &lt; b|a &gt; b]]')
    expect(clozeSlots(p.text)[1]).toEqual({ answer: 'a < b', choices: ['a > b'] })
  })
})

describe('outside WISEflow', () => {
  test('pop-ups become text with the content in brackets', () => {
    expect(flattenFeatures(`Les om ${POPUP}.`)).toBe('Les om <em>grunnvann</em> (Grunnvann er vann i porene i jord og berg.).')
    expect(htmlToText(`<p>Les om ${POPUP}</p>`)).toBe('Les om grunnvann (Grunnvann er vann i porene i jord og berg.)')
    expect(flattenFeatures('<span class="learnosity-feature"></span>x')).toBe('x')
  })

  test('Canvas gets the pop-up as text and the resource as a link', () => {
    const { tasks } = imported()
    const qti = projectToQti({ ...emptyProject(), tasks })
    const xml = Object.values(qti.xml).join('\n')
    expect(xml).not.toContain('learnosity-feature')
    expect(xml).toContain('grunnvann')
    expect(xml).toContain('Feltnotat.pdf')
  })

  test('Word gets every rich task, with and without the key', async () => {
    const { tasks } = imported()
    for (const withAnswers of [true, false]) {
      const bytes = await projectToDocx({ ...emptyProject(), tasks }, { withAnswers })
      expect(bytes.length).toBeGreaterThan(1000)
    }
  })
})

describe('cleaning HTML', () => {
  test('WISEflow markup survives pasting', () => {
    expect(sanitizeHtml(RICH)).toContain(POPUP)
    expect(sanitizeHtml(RICH)).toContain(RESOURCE)
    expect(sanitizeHtml('<span style="color: rgb(31, 111, 235); font-family: Arial">x</span>')).toBe('<span style="color:#1f6feb;">x</span>')
    expect(sanitizeHtml('<p style="text-align: center; margin: 0">x</p>')).toBe('<p style="text-align:center;">x</p>')
    expect(sanitizeHtml('<span class="evil" data-x="1" style="background:url(x)">x</span>')).toBe('<span>x</span>')
    expect(sanitizeHtml('<a href="https://x.no" target="_top">x</a>')).toBe('<a href="https://x.no">x</a>')
  })

  test('styles from the browser editor are cut to what WISEflow writes', () => {
    expect(normalizeStyles('<span style="color: rgb(255, 0, 0);">x</span><p style="text-align: right;">y</p>')).toBe(
      '<span style="color:#ff0000;">x</span><p style="text-align:right;">y</p>'
    )
    expect(normalizeStyles('<span style="font-family: Inter; font-size: 16px;">x</span>')).toBe('<span style="font-size:16px;">x</span>')
    expect(normalizeStyles('<strong style="font-weight: 700">x</strong>')).toBe('<strong>x</strong>')
  })

  test('only empty leftovers are washed away', () => {
    expect(cleanEditorJunk('a<span id="cke_bm_1S">&nbsp;</span>b<span>​</span>c<span>d</span>')).toBe('abc<span>d</span>')
  })
})
