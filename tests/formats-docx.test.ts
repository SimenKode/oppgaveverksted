import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { projectToDocx } from '../src/shared/formats/docx'
import { fixtureProject } from './fixture-project'

async function documentXml(withAnswers: boolean) {
  const bytes = await projectToDocx(fixtureProject(), { withAnswers, now: new Date('2026-11-27') })
  const zip = unzipSync(bytes)
  return { xml: strFromU8(zip['word/document.xml']), names: Object.keys(zip) }
}

describe('Word export for external review', () => {
  it('contains titles, answers and the image with answers', async () => {
    const { xml, names } = await documentXml(true)
    for (const t of ['Geografi - Hovedsteder', 'Vann - Tilstander', 'Kretsløp', 'Faseoverganger', 'Kartlegging', 'Fritt fall', 'Rapport']) {
      expect(xml).toContain(t)
    }
    expect(xml).toContain('FASIT-MCQ')
    expect(xml).toContain('FASIT-MATTE')
    expect(xml).toContain('✓ riktig')
    expect(xml).toContain('Poenggivning:')
    expect(xml).toContain('Delvis treff, minuspoeng 1')
    expect(xml).toContain('[oksygen]')
    expect(xml).toContain('H2O')
    expect(xml).toContain('Sand')
    expect(names.some((n) => n.startsWith('word/media/'))).toBe(true)
  })

  it('leaves all answer information out without answers', async () => {
    const { xml } = await documentXml(false)
    expect(xml).toContain('Geografi - Hovedsteder')
    for (const s of ['FASIT-', '✓ riktig', 'Poenggivning', '[oksygen]', 'Definisjonen.']) expect(xml).not.toContain(s)
    expect(xml).toContain('______')
  })
})
