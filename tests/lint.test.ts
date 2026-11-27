import { expect, test } from 'vitest'
import { lintProject } from '../src/shared/lint'
import { emptyProject, newTask, type McqPart } from '../src/shared/model'

test('flags multiple choice without a correct answer and too few options', () => {
  const p = emptyProject()
  const t = newTask('mcq', 'A')
  const m = t.parts[0] as McqPart
  m.stimulus = 'Spm'
  m.options = [
    { id: '1', text: 'a', correct: false },
    { id: '2', text: 'b', correct: false }
  ]
  p.tasks = [t]
  const msgs = lintProject(p).map((i) => i.message)
  expect(msgs.some((x) => x.includes('ingen alternativer er merket'))).toBe(true)
  m.options[0].correct = true
  expect(lintProject(p).some((i) => i.message.includes('Anbefalt er n + 5 = 6'))).toBe(true)
})

test('warns when essays give fewer points than closed tasks', () => {
  const p = emptyProject()
  const a = newTask('mcq', 'A')
  a.parts[0].points = 2
  const b = newTask('essay', 'B')
  b.parts[0].points = 1
  p.tasks = [a, b]
  expect(lintProject(p).some((i) => i.message.includes('høyere poeng for skriveoppgaver'))).toBe(true)
})
