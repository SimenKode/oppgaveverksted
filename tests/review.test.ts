import { describe, expect, test } from 'vitest'
import { buildApprovalPlan, buildReviewPlan, buildRevisePlan } from '../src/shared/ai/prompts'
import { mergeReviewItems, reviewFromJson, revisedFromJson, taskKey } from '../src/shared/ai/review'
import { parseReply } from '../src/shared/ai/parse'
import { defaultSettings } from '../src/shared/settings'
import { fixtureProject } from './fixture-project'

const big = { ...defaultSettings(), maxMessageChars: 200000 }

describe('academic and structural remarks are kept apart', () => {
  test('the review prompt asks for both kinds', () => {
    const t = buildReviewPlan(fixtureProject(), big).messages.at(-1)!.text
    expect(t).toContain('### Faglig')
    expect(t).toContain('### Oppgavestruktur')
    expect(t).toContain('"faglig"')
    expect(t).toContain('"struktur"')
  })

  test('the reply is split into the two kinds, and the worst severity wins', () => {
    const p = fixtureProject()
    const { review } = reviewFromJson(
      {
        oppgaveverksted: 'kontroll',
        oppgaver: [
          {
            nr: 1,
            alvorlighet: 'ok',
            faglig: { alvorlighet: 'alvorlig', problemer: ['Fasiten er feil'], forslag: ['Rett fasiten'] },
            struktur: { alvorlighet: 'mindre', problemer: ['Alternativ C er lengst'], forslag: [] }
          },
          { nr: 2, alvorlighet: 'mindre', problemer: ['Gammelt format'], forslag: ['Uten slag'] }
        ]
      },
      p.tasks
    )
    const [a, b] = review.items
    expect(a.severity).toBe('alvorlig')
    expect(a.academic).toEqual({ issues: ['Fasiten er feil'], suggestions: ['Rett fasiten'] })
    expect(a.structural).toEqual({ issues: ['Alternativ C er lengst'], suggestions: [] })
    expect(a.issues).toEqual([])
    // Remarks without a kind are kept as they are
    expect(b.academic).toBeUndefined()
    expect(b.issues).toEqual(['Gammelt format'])
    expect(b.severity).toBe('mindre')
  })
})

describe('academic approval', () => {
  test('the first message explains the job, the next ones only send the task', () => {
    const p = fixtureProject()
    const first = buildApprovalPlan(p, big, p.tasks[0], 0, 3).messages.at(-1)!.text
    expect(first).toMatch(/^# Oppgaveverksted: faglig godkjenning/)
    expect(first).toContain('én og én')
    expect(first).toContain('"nr": 1')
    const second = buildApprovalPlan(p, big, p.tasks[1], 1, 3)
    expect(second.messages).toHaveLength(1)
    expect(second.messages[0].text).toContain('oppgave 2 av 3')
    expect(second.messages[0].text).toContain('"nr": 2')
    expect(second.attachments).toEqual([])
  })

  test('the verdict is read, and the task fingerprint is stored', () => {
    const p = fixtureProject()
    const text = '```json\n' + JSON.stringify({ oppgaveverksted: 'godkjenning', oppgaver: [{ nr: 3, vurdering: 'Godkjent med merknader', faglig: { problemer: ['Kildehenvisning mangler'] } }] }) + '\n```'
    const r = parseReply(text)
    expect(r.kind).toBe('kontroll')
    const { review } = reviewFromJson(r.json, [p.tasks[2]], p.tasks)
    const it = review.items[0]
    expect(it.taskId).toBe(p.tasks[2].id)
    expect(it.approval).toBe('merknader')
    expect(it.approvalKey).toBe(taskKey(p.tasks[2]))
    expect(it.severity).toBe('mindre')
    for (const [v, want] of [
      ['godkjent', 'godkjent'],
      ['ikke godkjent', 'ikke_godkjent']
    ] as const) {
      expect(reviewFromJson({ oppgaver: [{ nr: 1, vurdering: v }] }, p.tasks).review.items[0].approval).toBe(want)
    }
  })

  test('a later quality check keeps the approval', () => {
    const p = fixtureProject()
    const appr = reviewFromJson({ oppgaver: [{ nr: 1, vurdering: 'godkjent' }] }, p.tasks).review.items
    const check = reviewFromJson({ oppgaver: [{ nr: 1, alvorlighet: 'mindre', struktur: { problemer: ['x'] } }] }, p.tasks).review.items
    const merged = mergeReviewItems(appr, check)
    expect(merged).toHaveLength(1)
    expect(merged[0].approval).toBe('godkjent')
    expect(merged[0].structural?.issues).toEqual(['x'])
  })

  test('the fingerprint changes when the task changes', () => {
    const p = fixtureProject()
    const before = taskKey(p.tasks[0])
    p.tasks[0].parts[0].answerKey += ' endret'
    expect(taskKey(p.tasks[0])).not.toBe(before)
  })
})

describe('revise and make again as another type', () => {
  test('the prompt numbers the tasks and asks for changes by kind', () => {
    const p = fixtureProject()
    const t = buildRevisePlan(p, big, [p.tasks[1], p.tasks[3]], 'Bedre gale alternativer').messages.at(-1)!.text
    expect(t).toContain('"nr": 2')
    expect(t).toContain('"nr": 4')
    expect(t).toContain('Bedre gale alternativer')
    expect(t).toContain('"endringer"')
  })

  test('another type brings that type\'s rules and example', () => {
    const p = fixtureProject()
    const t = buildRevisePlan(p, big, [p.tasks[0]], '', 'classification').messages.at(-1)!.text
    expect(t).toContain('som klassifisering')
    expect(t).toContain('"type": "klassifisering"')
    expect(t).toMatch(/^# Oppgaveverksted: lag oppgaver på nytt/)
  })

  test('revised tasks are matched by number and keep their ids', () => {
    const p = fixtureProject()
    const sent = [p.tasks[1], p.tasks[3]]
    const { revised, warnings } = revisedFromJson(
      {
        oppgaveverksted: 'oppgaver',
        oppgaver: [
          { nr: 4, tittel: 'Fire', deler: [{ type: 'essay', oppgavetekst: 'A' }], endringer: { faglig: ['Ny fasit'], struktur: ['Kortere tekst'] } },
          { nr: 2, tittel: 'To', deler: [{ type: 'flervalg', oppgavetekst: 'B', alternativer: [{ tekst: 'x', riktig: true }] }] }
        ]
      },
      sent,
      p.tasks
    )
    expect(warnings).toEqual([])
    expect(revised.map((r) => r.taskId)).toEqual([p.tasks[3].id, p.tasks[1].id])
    expect(revised[0].task.id).toBe(p.tasks[3].id)
    expect(revised[0].changes).toEqual({ academic: ['Ny fasit'], structural: ['Kortere tekst'] })
  })

  test('a missing task is reported', () => {
    const p = fixtureProject()
    const { revised, warnings } = revisedFromJson({ oppgaver: [{ nr: 2, tittel: 'To', deler: [{ type: 'essay', oppgavetekst: 'B' }] }] }, [p.tasks[1], p.tasks[2]], p.tasks)
    expect(revised).toHaveLength(1)
    expect(warnings.join(' ')).toContain(p.tasks[2].title)
  })
})

test('a revision that only repeats the template placeholder is ignored quietly', () => {
  const p = fixtureProject()
  const { review, warnings } = reviewFromJson(
    { oppgaver: [{ nr: 1, vurdering: 'godkjent', revidert: { tittel: '…', deler: ['… samme format …'] } }] },
    p.tasks
  )
  expect(review.items[0].revised).toBeUndefined()
  expect(warnings).toEqual([])
})
