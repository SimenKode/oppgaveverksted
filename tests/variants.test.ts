import { expect, test } from 'vitest'
import { projectToWiseflow, wiseflowToTasks } from '../src/shared/formats/wiseflow'
import { buildGenerationPlan } from '../src/shared/ai/prompts'
import { aiTasksToTasks } from '../src/shared/ai/schema'
import { defaultSettings } from '../src/shared/settings'
import { emptyProject, newPart, newTask, type ClozePart, type ImageLabelPart } from '../src/shared/model'

type J = any

test('drop-down cloze exports as clozedropdown and imports back', () => {
  const p = emptyProject()
  const t = newTask('cloze', 'Fag - Rullgardin')
  const c = t.parts[0] as ClozePart
  c.variant = 'dropdown'
  c.stimulus = 'Velg'
  c.text = 'Vann koker ved [[100|50|150]] °C og fryser ved [[0|4]] °C.'
  p.tasks = [t]
  const q = (projectToWiseflow(p) as J).data[0].questions[0]
  expect(q.type).toBe('clozedropdown')
  expect(q.metadata.name).toBe('Fyll ut tekst med drop-down')
  expect(q.data.template).toContain('{{response}}')
  expect(q.data.possible_responses).toEqual([
    ['100', '50', '150'],
    ['0', '4']
  ])
  expect(q.data.validation.valid_response.value).toEqual(['100', '0'])
  const back = wiseflowToTasks(projectToWiseflow(p)).tasks[0].parts[0] as ClozePart
  expect(back.variant).toBe('dropdown')
  expect(back.text).toContain('[[100|50|150]]')
})

test('text image label exports as imageclozetext with positions', () => {
  const p = emptyProject()
  const t = newTask('imagelabel', 'Fag - Kart')
  const l = t.parts[0] as ImageLabelPart
  l.variant = 'text'
  l.image = { src: 'https://example.org/a.png', width: 500, height: 300, alt: 'kart' }
  l.containers = [{ id: 'a', x: 10.123, y: 20, w: 15, h: 8, answer: 'skog', choices: [] }]
  p.tasks = [t]
  const q = (projectToWiseflow(p) as J).data[0].questions[0]
  expect(q.type).toBe('imageclozetext')
  expect(q.data.response_positions).toEqual([{ x: 10.12, y: 20 }])
  expect(q.data.validation.valid_response.value).toEqual(['skog'])
  const back = wiseflowToTasks(projectToWiseflow(p)).tasks[0].parts[0] as ImageLabelPart
  expect(back.variant).toBe('text')
})

test('essays, drawing and file upload match the fields WISEflow writes', () => {
  const p = emptyProject()
  const t = newTask('mathessay', 'Fag - Regning')
  t.parts.push(newPart('chemessay'), newPart('drawing'), newPart('fileupload'))
  p.tasks = [t]
  const qs = (projectToWiseflow(p) as J).data[0].questions
  expect(qs[0].data).toMatchObject({ type: 'formulaessayV2', is_math: true, symbols: ['algebra', 'greek'], ui_style: { default_mode: 'math' } })
  expect(qs[0].data.max_length).toBeUndefined()
  expect(qs[1].data.symbols).toEqual(['chemistry', 'qwerty'])
  expect(qs[2].data.line_color).toEqual(['rgba(21, 101, 192, 1)'])
  expect(qs[3].data).toMatchObject({ allow_pdf: true, allow_png: true, max_files: 1 })
  const item = (projectToWiseflow(p) as J).data[0]
  expect(item.definition.widgets[0].widget_type).toBe('response')
})

test('free order asks for the remaining tasks and points, with composite tasks', () => {
  const p = emptyProject()
  p.order.mode = 'free'
  p.order.free = { taskCount: 15, totalPoints: 25, allowedTypes: ['mcq', 'essay', 'cloze'], compositeCount: 3 }
  const s = { ...defaultSettings(), perRound: 8 }
  const first = buildGenerationPlan(p, s).messages.at(-1)!.text
  expect(first).toContain('ca. 15 oppgaver og til sammen 25 poeng')
  expect(first).toContain('Lag nå 8 oppgaver')
  expect(first).toContain('sammensatte oppgaver')
  expect(first).toContain('Skriveoppgaver (essay, matematisk essay) skal gi høyere poengsum')
  // after the first round: 8 tasks, 13 points exist
  p.tasks = Array.from({ length: 8 }, (_, i) => {
    const t = newTask('mcq', `T${i}`)
    t.parts[0].points = i < 5 ? 1.5 : 1.75
    return t
  })
  const second = buildGenerationPlan(p, s).messages.at(-1)!.text
  expect(second).toContain('Lag nå 7 oppgaver som til sammen gir nøyaktig 12,25 poeng')
})

test('AI drop-down cloze is recognised from the | syntax', () => {
  const { tasks } = aiTasksToTasks({ oppgaver: [{ tittel: 'A', deler: [{ type: 'fyll_inn', tekst: 'Det heter [[grunnvann|overvann]].' }] }] })
  expect((tasks[0].parts[0] as ClozePart).variant).toBe('dropdown')
})
