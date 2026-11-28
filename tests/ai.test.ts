import { describe, expect, test } from 'vitest'
import { extractJson, parseReply, looksLikeReply } from '../src/shared/ai/parse'
import { aiTasksToTasks, taskToAi } from '../src/shared/ai/schema'
import { buildGenerationPlan, buildReviewPlan, expandOrder, fileGroups } from '../src/shared/ai/prompts'
import { reviewFromJson } from '../src/shared/ai/review'
import { defaultSettings } from '../src/shared/settings'
import { emptyProject, type ClassificationPart, type ClozePart, type McqPart } from '../src/shared/model'
import { fixtureProject } from './fixture-project'

describe('reading Copilot replies', () => {
  test('finds fenced JSON in prose and repairs common mistakes', () => {
    const text = 'Her er oppgavene:\n\n```json\n{ “oppgaveverksted”: "oppgaver", "oppgaver": [ {"tittel": "A", "deler": [],}, ], }\n```\nLykke til!'
    const r = parseReply(text)
    expect(r.kind).toBe('oppgaver')
    expect((r.json as any).oppgaver[0].tittel).toBe('A')
  })

  test('handles raw newlines inside strings', () => {
    expect(extractJson('{"oppgaveverksted":"kontroll","helhetsvurdering":"linje 1\nlinje 2"}')).toEqual({
      oppgaveverksted: 'kontroll',
      helhetsvurdering: 'linje 1\nlinje 2'
    })
  })

  test('gives a readable error when there is no JSON', () => {
    expect(() => extractJson('Beklager, jeg kan ikke hjelpe med det.')).toThrow(/Fant ingen JSON/)
  })

  test('clipboard watcher only reacts to text with the marker', () => {
    expect(looksLikeReply('hei')).toBe(false)
    expect(looksLikeReply('```json\n{"oppgaveverksted":"oppgaver"}\n```')).toBe(true)
  })
})

describe('AI format → tasks', () => {
  test('converts all common types and forgives key variations', () => {
    const { tasks, warnings } = aiTasksToTasks({
      oppgaveverksted: 'oppgaver',
      oppgaver: [
        { tittel: 'MC', deler: [{ type: 'Flervalg', oppgavetekst: 'Spm?', poeng: '1,5', alternativer: [{ tekst: 'A', riktig: true }, 'B', { text: 'C', correct: false }] }] },
        {
          tittel: 'Klass',
          deler: [
            {
              type: 'klassifisering',
              kolonner: ['Fast stoff', 'Gass'],
              rader: ['H2O', 'CO2'],
              plasseringer: [
                { element: 'Is', rad: 'H2O', kolonne: 'Fast stoff' },
                { element: 'Fargeløs', rad: 'H2O', kolonne: 'Gass' },
                { element: 'Fargeløs', rad: 'CO2', kolonne: 'Gass' }
              ],
              feil_elementer: ['Sand']
            }
          ]
        },
        { tittel: 'Fyll', type: 'fyll_inn', tekst: 'Is smelter til [[vann]].' },
        { tittel: 'Ukjent', deler: [{ type: 'hotspot' }] }
      ]
    })
    expect(tasks.length).toBe(3)
    const mcq = tasks[0].parts[0] as McqPart
    expect(mcq.points).toBe(1.5)
    expect(mcq.options.map((o) => [o.text, o.correct])).toEqual([
      ['A', true],
      ['B', false],
      ['C', false]
    ])
    const c = tasks[1].parts[0] as ClassificationPart
    expect(c.items.map((i) => i.text)).toEqual(['Is', 'Fargeløs', 'Sand'])
    const cshId = c.items[1].id
    expect(c.cells[1]).toEqual([cshId])
    expect(c.cells[3]).toEqual([cshId])
    expect((tasks[2].parts[0] as ClozePart).text).toContain('[[vann]]')
    expect(warnings.some((w) => w.includes('hotspot'))).toBe(true)
  })

  test('model → AI format → model keeps the content', () => {
    const p = fixtureProject()
    const again = aiTasksToTasks({ oppgaver: p.tasks.map(taskToAi) }).tasks
    expect(again.map((t) => t.parts.map((x) => x.type))).toEqual(p.tasks.map((t) => t.parts.map((x) => x.type)))
  })
})

describe('prompts', () => {
  test('generation prompt contains the order, the rules and the schema', () => {
    const p = emptyProject()
    p.courseCode = 'BYG1001'
    const plan = buildGenerationPlan(p, defaultSettings())
    expect(plan.messages.length).toBe(1)
    const t = plan.messages[0].text
    expect(t).toContain('5 × Flervalg')
    expect(t).toContain('n riktige + 5 gale')
    expect(t).toContain('"oppgaveverksted": "oppgaver"')
    expect(t).toContain('emnet BYG1001')
  })

  test('long sources are split into several messages under the limit', () => {
    const p = emptyProject()
    p.sources = [
      { id: 's', role: 'syllabus', kind: 'file', location: '/x.pdf', label: 'Bok', text: 'Setning om vann. '.repeat(3000), status: 'ready', include: true, mode: 'text' }
    ]
    const s = { ...defaultSettings(), maxMessageChars: 12000, maxSourceChars: 100000 }
    const plan = buildGenerationPlan(p, s)
    expect(plan.messages.length).toBeGreaterThan(2)
    for (const m of plan.messages.slice(0, -1)) expect(m.text.length).toBeLessThanOrEqual(12000)
    expect(plan.messages[0].text).toMatch(/^Dette er del 1 av/)
    expect(plan.messages.at(-1)!.text).toContain('## Bestilling')
  })

  test('attached files are named, not pasted', () => {
    const p = emptyProject()
    p.sources = [{ id: 's', role: 'syllabus', kind: 'file', location: '/bok.pdf', label: 'bok.pdf', text: 'HEMMELIG TEKST', status: 'ready', include: true, mode: 'attach' }]
    const plan = buildGenerationPlan(p, defaultSettings())
    expect(plan.attachments.length).toBe(1)
    expect(plan.messages[0].text).toContain('bok.pdf')
    expect(plan.messages[0].text).not.toContain('HEMMELIG TEKST')
  })

  test('orders larger than one round are split into rounds', () => {
    const p = emptyProject()
    p.order.types = [{ type: 'mcq', count: 25, points: 1 }]
    const s = { ...defaultSettings(), perRound: 10 }
    expect(expandOrder(p.order).length).toBe(25)
    expect(buildGenerationPlan(p, s, 2).messages[0].text).toContain('Lag 5 oppgaver (runde 3 av 3)')
  })

  test('free order: the last round must hit the total, and no part may get 0 points', () => {
    const p = fixtureProject()
    p.order.mode = 'free'
    const have = p.tasks.length
    p.order.free = { ...p.order.free, taskCount: have + 3, totalPoints: 100 }
    const t = buildGenerationPlan(p, defaultSettings()).messages.at(-1)!.text
    expect(t).toContain('Lag nå 3 oppgaver som til sammen gir nøyaktig')
    expect(t).toMatch(/summen av «poeng» for alle deler i svaret skal være nøyaktig/)
    expect(t).toContain('skal aldri ha 0 poeng')
  })

  test('free order: when earlier rounds used up the points, Copilot gets a minimum and the lecturer is told', () => {
    const p = fixtureProject()
    p.order.mode = 'free'
    p.order.free = { ...p.order.free, taskCount: p.tasks.length + 4, totalPoints: 1 }
    const plan = buildGenerationPlan(p, defaultSettings())
    expect(plan.messages.at(-1)!.text).toContain('til sammen gir nøyaktig 2 poeng')
    expect(plan.notes.some((n) => n.includes('totalsummen blir høyere enn bestilt'))).toBe(true)
  })

  test('a part Copilot gave 0 points is reported', () => {
    const { tasks, warnings } = aiTasksToTasks({
      oppgaveverksted: 'oppgaver',
      oppgaver: [{ tittel: 'Drøft', deler: [{ type: 'essay', oppgavetekst: 'Drøft', poeng: 0, fasit: 'x' }] }]
    })
    expect(tasks[0].parts[0].points).toBe(0)
    expect(warnings.some((w) => w.includes('0 poeng') && w.includes('Essay'))).toBe(true)
  })

  test('review prompt numbers the tasks and includes the answer key', () => {
    const p = fixtureProject()
    const t = buildReviewPlan(p, { ...defaultSettings(), maxMessageChars: 100000 }).messages.at(-1)!.text
    expect(t).toContain('"nr": 1')
    expect(t).toContain('FASIT-MCQ')
    expect(t).toContain('"oppgaveverksted": "kontroll"')
  })

  test('review reply maps to tasks by number', () => {
    const p = fixtureProject()
    const { review } = reviewFromJson(
      {
        oppgaveverksted: 'kontroll',
        helhetsvurdering: 'Bra',
        oppgaver: [{ nr: 2, alvorlighet: 'Alvorlig', problemer: ['Tvetydig'], revidert: { tittel: 'Ny', deler: [{ type: 'essay', oppgavetekst: 'X' }] } }]
      },
      p.tasks
    )
    expect(review.items[0].taskId).toBe(p.tasks[1].id)
    expect(review.items[0].severity).toBe('alvorlig')
    expect(review.items[0].revised?.parts[0].type).toBe('essay')
  })
})

describe('guards against reading our own prompt as a reply', () => {
  test('the prompt itself is refused', () => {
    const plan = buildGenerationPlan(emptyProject(), defaultSettings())
    expect(() => parseReply(plan.messages.at(-1)!.text)).toThrow(/meldingen til Copilot/)
  })
  test('the bare template is refused', () => {
    const plan = buildGenerationPlan(emptyProject(), defaultSettings())
    const json = plan.messages.at(-1)!.text.split('```json\n')[1].split('\n```')[0]
    expect(() => parseReply(json)).toThrow(/malen/)
  })
})

test('review groups use the quiz numbering both ways', () => {
  const p = fixtureProject()
  const group = p.tasks.slice(5, 7)
  const msg = buildReviewPlan(p, { ...defaultSettings(), maxMessageChars: 100000 }, group).messages.at(-1)!.text
  expect(msg).toContain('"nr": 6')
  expect(msg).toContain('Du kontrollerer 2 av prøvens 8 oppgaver')
  const { review } = reviewFromJson({ oppgaver: [{ nr: 7, alvorlighet: 'mindre', problemer: ['x'] }] }, group, p.tasks)
  expect(review.items[0].taskId).toBe(p.tasks[6].id)
})

describe('fileGroups', () => {
  test('splits files into groups Copilot accepts', () => {
    expect(fileGroups([1, 2, 3, 4, 5, 6, 7, 8], 5)).toEqual([[1, 2, 3, 4, 5], [6, 7, 8]])
    expect(fileGroups([1, 2, 3], 3)).toEqual([[1, 2, 3]])
    expect(fileGroups([1, 2], 0)).toEqual([[1], [2]])
    expect(fileGroups([], 3)).toEqual([])
  })
})
