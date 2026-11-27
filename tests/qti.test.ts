import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { projectToQtiXml, projectToQtiZip } from '../src/shared/formats/qti'
import { fixtureProject } from './fixture-project'

function balanced(xml: string, tag: string) {
  const open = (xml.match(new RegExp(`<${tag}(\\s[^>]*[^/])?>`, 'g')) ?? []).length
  const close = (xml.match(new RegExp(`</${tag}>`, 'g')) ?? []).length
  expect(open, tag).toBe(close)
}

describe('Canvas QTI export', () => {
  const zip = unzipSync(projectToQtiZip(fixtureProject()))
  const names = Object.keys(zip)
  const manifest = strFromU8(zip['imsmanifest.xml'])
  const assessPath = names.find((n) => /^g[0-9a-f]+\/g[0-9a-f]+\.xml$/.test(n))!
  const xml = strFromU8(zip[assessPath])

  it('has manifest, assessment in its own folder, and the image', () => {
    expect(assessPath).toBeTruthy()
    expect(manifest).toContain('type="imsqti_xmlv1p2"')
    expect(manifest).toContain(`href="${assessPath}"`)
    const img = names.find((n) => n.startsWith('web_resources/images/'))
    expect(img).toMatch(/\.png$/)
    expect(manifest).toContain(`href="${img}"`)
    expect(xml).toContain('$IMS-CC-FILEBASE$/images/bilde1.png')
    expect(xml).not.toContain('data:image')
  })

  it('is well-formed enough (balanced tags, escaped title)', () => {
    for (const t of ['item', 'presentation', 'resprocessing', 'response_lid', 'render_choice', 'response_label', 'material', 'mattext', 'respcondition', 'itemfeedback', 'questestinterop', 'assessment', 'section']) {
      balanced(xml, t)
    }
    expect(xml).toContain('title="Testquiz &lt;vann&gt; &amp; is"')
    expect(xml).not.toMatch(/<mattext[^>]*><p>/) // HTML must be escaped inside mattext
  })

  it('maps every type to the right Canvas question type', () => {
    const types = [...xml.matchAll(/<fieldlabel>question_type<\/fieldlabel><fieldentry>([a-z_]+)</g)].map((m) => m[1])
    expect(types).toEqual([
      'multiple_choice_question',
      'multiple_answers_question',
      'essay_question',
      'matching_question',
      'fill_in_multiple_blanks_question',
      'multiple_dropdowns_question',
      'text_only_question',
      'file_upload_question',
      'essay_question',
      'file_upload_question'
    ])
    const points = [...xml.matchAll(/<fieldlabel>points_possible<\/fieldlabel><fieldentry>([\d.]+)</g)].map((m) => m[1])
    expect(points).toEqual(['1.0', '1.0', '2.0', '1.0', '1.0', '1.0', '0.0', '0.5', '1.5', '3.0'])
  })

  it('scores multiple choice correctly', () => {
    const items = xml.split('<item ').slice(1)
    // single correct: the varequal points at the first option's ident
    const single = items[0]
    const firstId = single.match(/<response_label ident="(\d+)">/)![1]
    expect(single).toContain(`<varequal respident="response1">${firstId}</varequal></conditionvar><setvar action="Set" varname="SCORE">100`)
    expect(single).toContain('(1 rett svar)')
    // multiple: two plain varequal + one negated
    const multi = items[1]
    expect(multi).toContain('rcardinality="Multiple"')
    expect((multi.match(/<not><varequal/g) ?? []).length).toBe(1)
  })

  it('builds matching with row–column choices and a no-category choice for distractors', () => {
    const m = xml.split('<item ').slice(1)[3]
    expect(m).toContain('H2O – Fast stoff')
    expect(m).toContain('CO2 – Gass')
    expect(m).toContain('Hører ikke til noen kategori')
    expect((m.match(/<response_lid /g) ?? []).length).toBe(4)
    expect((m.match(/action="Add">25</g) ?? []).length).toBe(4)
  })

  it('builds blanks and dropdowns', () => {
    const items = xml.split('<item ').slice(1)
    expect(items[4]).toContain('[blank1]')
    expect(items[4]).toContain('response_blank2')
    expect(items[4]).toContain('>oksygen<')
    expect(items[5]).toContain('Boks 1: [boks1]')
    // drag pool offers every label in every box
    expect((items[5].match(/>Øst</g) ?? []).length).toBe(2)
  })

  it('projectToQtiXml returns the assessment', () => {
    const only = projectToQtiXml(fixtureProject())
    expect(only).toContain('<questestinterop')
    expect(only).toContain('<section ident="root_section">')
  })

  it('puts the answer key in general feedback', () => {
    expect(xml).toContain('<itemfeedback ident="general_fb">')
    expect(xml).toContain('FASIT-MCQ')
    expect(xml).toContain('FASIT-KLASS')
    // a part without answer key has no dangling feedback link
    const fill = xml.split('<item ').slice(1)[4]
    expect(fill).not.toContain('general_fb')
  })
})
