import { describe, expect, test } from 'vitest'
import { currentTerm, parsePlan, parseSearch, planText, planUrl, rankCourses, termLabel } from '../src/shared/usn'
import { htmlToText } from '../src/shared/html'

describe('USN course plans', () => {
  test('builds the address USN uses', () => {
    expect(planUrl({ code: ' pb1030 ', version: '1', year: 2026, semester: 'HØST' })).toBe(
      'https://www.usn.no/studier/studie-og-emneplaner/#/emne/PB1030_1_2026_H%C3%98ST'
    )
    expect(planUrl({ code: 'MM-ACC4700', version: '2', year: 2027, semester: 'VÅR' })).toBe(
      'https://www.usn.no/studier/studie-og-emneplaner/#/emne/MM-ACC4700_2_2027_V%C3%85R'
    )
  })

  test('reads an address back', () => {
    expect(parsePlan('https://www.usn.no/studier/studie-og-emneplaner/#/emne/PB1030_1_2026_H%C3%98ST')).toEqual({
      code: 'PB1030',
      version: '1',
      year: 2026,
      semester: 'HØST'
    })
    expect(parsePlan('SEMP6301_2_2026_HØST')?.version).toBe('2')
    expect(parsePlan('https://www.usn.no/om-usn')).toBeNull()
  })

  test('suggests the coming term', () => {
    expect(currentTerm(new Date('2026-03-01'))).toEqual({ year: 2026, semester: 'VÅR' })
    expect(currentTerm(new Date('2026-08-20'))).toEqual({ year: 2026, semester: 'HØST' })
    expect(currentTerm(new Date('2026-11-27'))).toEqual({ year: 2027, semester: 'VÅR' })
    expect(termLabel(2026, 'HØST')).toBe('2026 høst')
  })

  test('reads search replies and ranks them', () => {
    const reply = {
      stedkode: [
        {
          stedkode: '222_58_1_0',
          emneplaninfo: [
            { emneplanid: 'PB1031_1_2026_HØST', emneplaninfodata: [{ language: 'B', metadatainfo: { emnenavn: 'Geoteknikk videregående', studiepoeng: '5', fakultet: 'TNM' } }] },
            {
              emneplanid: 'PB1030_1_2026_HØST',
              emneplaninfodata: [
                { language: 'E', metadatainfo: { emnenavn: 'Geology and geotechnics' } },
                { language: 'B', metadatainfo: { emnenavn: 'Geologi og geoteknikk', studiepoeng: '5', fakultet: 'TNM' } }
              ]
            },
            { emneplanid: 'XX9999_1_2026_HØST', emneplaninfodata: [{ language: 'B', metadatainfo: { emnenavn: 'Noe helt annet' } }] }
          ]
        }
      ]
    }
    const all = parseSearch(reply)
    expect(all).toHaveLength(3)
    expect(all[1].name).toBe('Geologi og geoteknikk')
    expect(rankCourses(all, 'pb1030').map((c) => c.code)).toEqual(['PB1030'])
    expect(rankCourses(all, 'PB103').map((c) => c.code)).toEqual(['PB1030', 'PB1031'])
    expect(rankCourses(all, 'geotek').map((c) => c.code)).toEqual(['PB1030', 'PB1031'])
  })

  test('turns a plan into text for the prompt', () => {
    const t = planText(
      {
        emneplandata: [
          { language: 'E', metadata: { emnekode: 'PB1030', emnenavn: 'Geology' } },
          {
            language: 'B',
            metadata: {
              emnekode: 'PB1030',
              emnenavn: 'Geologi og geoteknikk',
              overskrift: 'Emneplan for Geologi og geoteknikk',
              studiepoeng: '5',
              appliesto: 'Undervisningsstart høst 2026',
              infotyper: '<h2>Læringsutbytte</h2><p>Kandidaten kan <strong>forklare</strong> skred.</p>'
            }
          }
        ]
      },
      htmlToText
    )
    expect(t?.title).toBe('PB1030 Geologi og geoteknikk')
    expect(t?.text).toContain('Undervisningsstart høst 2026')
    expect(t?.text).toContain('Kandidaten kan forklare skred.')
  })
})
