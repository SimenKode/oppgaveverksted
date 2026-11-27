import { describe, expect, test } from 'vitest'
import { projectToWiseflow, wiseflowToTasks } from '../src/shared/formats/wiseflow'
import { fixtureProject } from './fixture-project'
import type { McqPart } from '../src/shared/model'

type J = any

describe('WISEflow export', () => {
  const out = projectToWiseflow(fixtureProject(), { now: new Date('2026-11-27T12:00:00Z') }) as J

  test('has the shape of a WISEflow item export', () => {
    expect(out.metadata).toMatchObject({ author_version: '4.8.1', content: 'item', date_created: 1795780800 })
    expect(Array.isArray(out.data)).toBe(true)
    for (const item of out.data) {
      expect(item.definition.template).toBe('dynamic')
      expect(item.status).toBe('published')
      const refs = item.definition.widgets.map((w: J) => w.reference)
      const all = [...item.questions, ...item.features].map((w: J) => w.reference)
      expect(new Set(refs)).toEqual(new Set(all))
    }
  })

  test('multiple choice follows the scoring rules from the manual', () => {
    const one = out.data[0].questions[0].data
    expect(one.ui_style).toEqual({ choice_label: 'upper-alpha', type: 'block' })
    expect(one.validation.scoring_type).toBe('exactMatch')
    expect(one.validation.penalty).toBeUndefined()
    expect(one.stimulus).toContain('(1 rett svar)')
    const many = out.data[1].questions[0].data
    expect(many.multiple_responses).toBe(true)
    expect(many.validation).toMatchObject({ scoring_type: 'partialMatchV2', penalty: 1, rounding: 'none', allow_negative_scores: false })
    expect(many.validation.valid_response.value).toEqual(['0', '1'])
  })

  test('answer key goes to the author comment, never to stimulus_review', () => {
    const d = out.data[0].questions[0].data
    expect(d.instructor_stimulus).toContain('FASIT-MCQ')
    expect(JSON.stringify(out)).not.toContain('stimulus_review')
  })

  test('every part type maps to a Learnosity type', () => {
    const types = out.data.flatMap((i: J) => [...i.questions, ...i.features].map((w: J) => w.type))
    for (const t of ['mcq', 'longtextV2', 'classification', 'clozetext', 'imageclozeassociationV2', 'sharedpassage']) expect(types).toContain(t)
  })

  test('classification with rows is stored row by row', () => {
    const item = out.data.find((i: J) => i.questions.some((q: J) => q.type === 'classification' && q.data.ui_style.row_titles))
    const q = item.questions.find((q: J) => q.type === 'classification').data
    expect(q.validation.scoring_type).toBe('partialMatchV2')
    expect(q.validation.penalty).toBeUndefined()
    expect(q.validation.valid_response.value.length).toBe(q.ui_style.row_count * q.ui_style.column_count)
  })

  test('fresh references by default', () => {
    expect(out.data[0].reference).not.toBe('t1')
    expect(out.data[0].reference).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('WISEflow import', () => {
  test('round trip keeps the content', () => {
    const p = fixtureProject()
    const back = wiseflowToTasks(projectToWiseflow(p)).tasks
    expect(back.length).toBe(p.tasks.length)
    const mcq = back[0].parts[0] as McqPart
    expect(mcq.options.map((o) => o.correct)).toEqual([true, false, false])
    expect(mcq.announceCorrectCount).toBe(true)
    expect(mcq.stimulus).not.toContain('rett svar')
    expect(back.map((t) => t.parts.map((x) => x.type))).toEqual(p.tasks.map((t) => t.parts.map((x) => x.type)))
  })

  test('association and sortlist become classification, scoring changes are reported', () => {
    const src = {
      data: [
        {
          reference: 'a',
          title: 'Fag - Tema 1',
          definition: { widgets: [{ reference: 'w1' }] },
          questions: [
            {
              type: 'association',
              widget_type: 'response',
              reference: 'w1',
              data: {
                type: 'association',
                stimulus: 'Koble',
                stimulus_list: ['Is', 'Damp'],
                possible_responses: ['Fast', 'Gass'],
                validation: { scoring_type: 'partialMatchV2', penalty: 1, valid_response: { score: 1, value: ['Gass', 'Fast'] } }
              }
            }
          ],
          features: []
        },
        {
          reference: 'b',
          title: 'Fag - Tema 2',
          definition: { widgets: [{ reference: 'w2' }] },
          questions: [
            {
              type: 'sortlist',
              widget_type: 'response',
              reference: 'w2',
              data: { type: 'sortlist', list: ['A', 'B', 'C'], validation: { scoring_type: 'partialMatchV2', valid_response: { score: 1, value: [2, 0, 1] } } }
            }
          ],
          features: []
        }
      ]
    }
    const { tasks, warnings } = wiseflowToTasks(src)
    const a = tasks[0].parts[0] as J
    expect(a.type).toBe('classification')
    expect(a.rows).toEqual(['Is', 'Damp'])
    expect(a.cells.map((c: string[]) => a.items.find((i: J) => i.id === c[0]).text)).toEqual(['Gass', 'Fast'])
    const b = tasks[1].parts[0] as J
    expect(b.cells.map((c: string[]) => b.items.find((i: J) => i.id === c[0]).text)).toEqual(['C', 'A', 'B'])
    expect(tasks[0].topic).toBe('Fag')
    expect(warnings.some((w) => w.includes('Matchliste'))).toBe(true)
    expect(warnings.some((w) => w.includes('Poenggivningen følger nå'))).toBe(true)
  })

  test('unknown widget types are kept unchanged', () => {
    const widget = { type: 'hotspot', widget_type: 'response', reference: 'h', data: { type: 'hotspot', foo: 1 }, metadata: { name: 'Hotspot' } }
    const { tasks } = wiseflowToTasks({ data: [{ reference: 'x', title: 'X', definition: { widgets: [{ reference: 'h' }] }, questions: [widget], features: [] }] })
    const out = projectToWiseflow({ ...fixtureProject(), tasks }) as J
    expect(out.data[0].questions[0].data).toEqual({ type: 'hotspot', foo: 1 })
    expect(out.data[0].questions[0].metadata.name).toBe('Hotspot')
  })

  test('rejects files that are not WISEflow exports', () => {
    expect(() => wiseflowToTasks({ foo: 1 })).toThrow()
  })
})
