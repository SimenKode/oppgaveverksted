// Synthetic project with one task per question type, used by format tests.
import type { Project } from '../src/shared/model'
import { emptyProject } from '../src/shared/model'

export const PNG_1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

export function fixtureProject(): Project {
  const p = emptyProject()
  p.title = 'Testquiz <vann> & is'
  p.courseCode = 'TST1000'
  p.semester = '2026 høst'
  p.tasks = [
    {
      id: 't1',
      title: 'Geografi - Hovedsteder',
      topic: 'Geografi',
      parts: [
        {
          id: 'p1',
          type: 'mcq',
          stimulus: 'Hva er hovedstaden i Norge?',
          points: 1,
          answerKey: 'FASIT-MCQ: Oslo er hovedstaden.',
          shuffle: true,
          announceCorrectCount: true,
          options: [
            { id: 'o1', text: 'Oslo', correct: true, rationale: 'Definisjonen.' },
            { id: 'o2', text: 'Bergen', correct: false },
            { id: 'o3', text: 'Trondheim', correct: false }
          ]
        }
      ]
    },
    {
      id: 't2',
      title: 'Vann - Tilstander',
      topic: 'Vann',
      parts: [
        {
          id: 'p2',
          type: 'mcq',
          stimulus: '<p>Hvilke er tilstandsformer for vann?</p>',
          points: 1,
          answerKey: '',
          shuffle: true,
          announceCorrectCount: false,
          options: [
            { id: 'a', text: 'Is', correct: true },
            { id: 'b', text: 'Damp', correct: true },
            { id: 'c', text: 'Sand', correct: false }
          ]
        }
      ]
    },
    {
      id: 't3',
      title: 'Kretsløp',
      topic: '',
      parts: [{ id: 'p3', type: 'essay', stimulus: 'Forklar vannets kretsløp.', points: 2, answerKey: 'FASIT-ESSAY', maxWords: 150, showWordCount: true }]
    },
    {
      id: 't4',
      title: 'Faseoverganger',
      topic: '',
      parts: [
        {
          id: 'p4',
          type: 'classification',
          stimulus: 'Plasser egenskapene.',
          points: 1,
          answerKey: 'FASIT-KLASS',
          columns: ['Fast stoff', 'Gass'],
          rows: ['H2O', 'CO2'],
          items: [
            { id: 'c3s', text: 'Is' },
            { id: 'csh', text: 'Fargeløs' },
            { id: 'ch', text: 'Tørris' },
            { id: 'cc', text: 'Sand' }
          ],
          cells: [['c3s'], ['csh'], ['ch'], ['csh']],
          shuffle: true
        }
      ]
    },
    {
      id: 't5',
      title: 'Vannets bestanddeler',
      topic: '',
      parts: [{ id: 'p5', type: 'cloze', variant: 'text', stimulus: 'Fyll inn.', points: 1, answerKey: '', text: 'Vann består av [[hydrogen]] og [[oksygen]].', caseSensitive: false }]
    },
    {
      id: 't6',
      title: 'Kartlegging',
      topic: '',
      parts: [
        {
          id: 'p6',
          type: 'imagelabel',
          variant: 'drag',
          stimulus: 'Sett riktig navn.',
          points: 1,
          answerKey: '',
          image: { src: PNG_1x1, width: 1, height: 1, alt: 'Kart' },
          imageDescription: '',
          containers: [
            { id: 'k1', x: 10, y: 10, w: 20, h: 10, answer: 'Nord', choices: [] },
            { id: 'k2', x: 50, y: 50, w: 20, h: 10, answer: 'Sør', choices: [] }
          ],
          distractors: ['Øst'],
          shuffle: true
        }
      ]
    },
    {
      id: 't7',
      title: 'Fritt fall',
      topic: '',
      parts: [
        { id: 'p7a', type: 'passage', stimulus: '<p>g = 9,81 m/s²</p>', points: 0, answerKey: '', heading: 'Oppgaveinformasjon' },
        { id: 'p7b', type: 'drawing', stimulus: 'Tegn banen.', points: 0.5, answerKey: 'FASIT-TEGN', image: null, imageDescription: 'Akse', lineWidth: 5, lineColors: ['#000'] },
        { id: 'p7c', type: 'mathessay', stimulus: 'Beregn falltiden.', points: 1.5, answerKey: 'FASIT-MATTE', maxWords: 0, showWordCount: false }
      ]
    },
    {
      id: 't8',
      title: 'Rapport',
      topic: '',
      parts: [{ id: 'p8', type: 'fileupload', stimulus: 'Last opp rapporten.', points: 3, answerKey: '', maxFiles: 1 }]
    }
  ]
  return p
}
