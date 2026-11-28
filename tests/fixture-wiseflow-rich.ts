// A synthetic WISEflow export with rich text in every field. It copies the
// *structure* of a real export (field names, CKEditor leftovers, how images,
// file resources and pop-ups are stored), but every text, address and id is
// made up. Never put a real export in the repository.

const IMG = (id: string) => `https://assets.example.org/author-assets/images/${id}`
const FILE = 'https://assets.example.org/author-assets/applications/0000-fil-1'

/** CKEditor leftovers WISEflow leaves in its fields */
export const JUNK = '<span id="cke_bm_77S">&nbsp;</span><span>​</span>'

export const POPUP =
  '<span class="learnosity-feature" data-content="Grunnvann er vann i porene i jord og berg." data-display_text="grunnvann" data-image_alt="" data-image_url="" data-simplefeature_id="11111111-2222-3333-4444-555555555555" data-type="popup"></span>'

export const RESOURCE = `<span class="resource" data-file-name="Feltnotat.pdf"><a class="lrn_cke_resourcewidget_a" href="${FILE}" target="_blank">Feltnotat.pdf</a></span>`

/** A field the way WISEflow's full editor stores it: colour, image, formula, table, quote, resource and pop-up */
export const RICH =
  `<p><strong>Les</strong> <em>teksten</em> <u>nøye</u>.${JUNK}<span style="color:#1f6feb;">Farget tekst</span>` +
  `<img alt="Skisse av brønn" src="${IMG('aaaa-1')}">\\(\\frac{Q}{A} = v\\)</p>\n\n` +
  '<blockquote>\n<table class="table">\n\t<tbody>\n\t\t<tr>\n\t\t\t<td>Vedlegg: ' +
  RESOURCE +
  '</td>\n\t\t\t<td>&nbsp;</td>\n\t\t</tr>\n\t\t<tr>\n\t\t\t<td>\n\t\t\t<ul>\n\t\t\t\t<li>' +
  POPUP +
  '&nbsp;</li>\n\t\t\t\t<li>\n\t\t\t\t<div class="lrn_clearfix">Unknown Feature type</div>\n\t\t\t\t</li>\n\t\t\t</ul>\n\t\t\t</td>\n\t\t</tr>\n\t</tbody>\n</table>\n</blockquote>\n\n<p>&nbsp;</p>\n'

const item = (reference: string, title: string, widgets: { reference: string; widget_type: string }[], questions: unknown[], features: unknown[] = []) => ({
  reference,
  title,
  description: '',
  stimulus: 'Les teksten',
  workflow: [],
  metadata: [],
  note: '',
  source: '',
  definition: { widgets, template: 'dynamic' },
  status: 'published',
  questions,
  features,
  tags: [],
  labels: []
})

const partial = (value: unknown[]) => ({ allow_negative_scores: true, scoring_type: 'partialMatch', valid_response: { score: 1, value } })

export function richExport() {
  return {
    data: [
      item('i-label', 'Merkelapp', [{ reference: 'w-label', widget_type: 'response' }], [
        {
          type: 'imageclozetext',
          widget_type: 'response',
          reference: 'w-label',
          metadata: { name: 'Merkelappbilde' },
          data: {
            type: 'imageclozetext',
            image: { src: IMG('bbbb-2'), width: 545, height: 340, title: 'Kart over nedbørfeltet' },
            possible_responses: ['[Valg A]', '[Valg B]'],
            response_container: { pointer: 'right' },
            response_positions: [
              { x: 54.68, y: 21.21 },
              { x: 37.75, y: 44.35 }
            ],
            aria_labels: ['Felt øverst', 'Felt nederst'],
            stimulus: RICH,
            stimulus_review: 'Veiledning',
            instructor_stimulus: RICH,
            validation: partial(['skog', 'myr']),
            is_math: true
          }
        }
      ]),
      item('i-draw', 'Tegning', [{ reference: 'w-draw', widget_type: 'response' }], [
        {
          type: 'drawing',
          widget_type: 'response',
          reference: 'w-draw',
          metadata: { name: 'Tegning' },
          data: {
            type: 'drawing',
            stimulus: RICH,
            stimulus_review: 'Veiledning',
            instructor_stimulus: 'Fasit',
            validation: { max_score: 3 },
            image: { source: IMG('cccc-3'), alt: 'Grunnriss', width: 1024, height: 682 },
            line_color: ['rgba(0, 116, 217, 1)', 'rgba(232, 180, 41, 1)'],
            is_math: true
          }
        }
      ]),
      item('i-chem', 'Kjemi', [{ reference: 'w-chem', widget_type: 'response' }], [
        {
          type: 'chemistryessayV2',
          widget_type: 'response',
          reference: 'w-chem',
          metadata: { name: 'Kjemisk essay' },
          data: {
            submit_over_limit: true,
            is_math: true,
            stimulus: RICH,
            symbols: ['chemistry', 'qwerty'],
            formatting_options: ['bold', 'italic', 'underline', '|', 'indentIncrease', 'indentDecrease', '|', 'formulaEditor', '|', 'undo', 'redo'],
            type: 'chemistryessayV2',
            ui_style: { default_mode: 'math', fontsize: '' },
            stimulus_review: 'Veiledning',
            instructor_stimulus: 'Fasit',
            validation: { max_score: 2 }
          }
        }
      ]),
      item(
        'i-file',
        'Fil og passasje',
        [
          { reference: 'w-pass', widget_type: 'feature' },
          { reference: 'w-file', widget_type: 'response' }
        ],
        [
          {
            type: 'fileupload',
            widget_type: 'response',
            reference: 'w-file',
            metadata: { name: 'Filopplastning' },
            data: {
              stimulus: 'Last opp skissen.',
              type: 'fileupload',
              allow_pdf: true,
              allow_jpg: true,
              allow_gif: true,
              allow_png: true,
              stimulus_review: 'Veiledning',
              instructor_stimulus: `Fasit med bilde&nbsp;<img alt="" src="${IMG('dddd-4')}">`,
              validation: { max_score: 2 },
              photo_capture: true,
              max_files: 2
            }
          }
        ],
        [
          {
            type: 'sharedpassage',
            widget_type: 'feature',
            reference: 'w-pass',
            metadata: { name: 'Passasje' },
            data: {
              type: 'sharedpassage',
              heading: 'Om feltet',
              content: RICH,
              metadata: { lexile: 'Lexile', flesch_kincaid: 'Flesch-Kincaid' },
              is_math: true,
              instructor_stimulus: 'Til sensor'
            }
          }
        ]
      ),
      item('i-math', 'Matte', [{ reference: 'w-math', widget_type: 'response' }], [
        {
          type: 'formulaessayV2',
          widget_type: 'response',
          reference: 'w-math',
          metadata: { name: 'Matematisk essay' },
          data: {
            submit_over_limit: true,
            is_math: true,
            stimulus: RICH,
            formatting_options: ['bold', 'italic', 'underline', '|', 'indentIncrease', 'indentDecrease', '|', 'formulaEditor', '|', 'undo', 'redo'],
            type: 'formulaessayV2',
            ui_style: { default_mode: 'math', fontsize: '' },
            metadata: { distractor_rationale: '<p>Vanlig feil: glemmer enheten</p>' },
            stimulus_review: 'Veiledning',
            instructor_stimulus: 'Fasit',
            validation: { max_score: 2 },
            symbols: ['algebra', 'units_si']
          }
        }
      ]),
      item('i-drop', 'Rullgardin', [{ reference: 'w-drop', widget_type: 'response' }], [
        {
          type: 'clozedropdown',
          widget_type: 'response',
          reference: 'w-drop',
          metadata: { name: 'Fyll ut tekst med drop-down' },
          data: {
            possible_responses: [
              ['sand', 'leire', 'grus'],
              ['høy', 'lav']
            ],
            response_container: { pointer: 'left' },
            stimulus: '<p>Velg riktig ord.</p>',
            template:
              `<p>Vann renner raskest gjennom {{response}}, og permeabiliteten er da {{response}}.&nbsp;${JUNK}<img alt="Snitt" src="${IMG('eeee-5')}">\\(k = 10^{-3}\\)</p>\n\n` +
              `<blockquote>\n<table class="table">\n\t<tbody>\n\t\t<tr>\n\t\t\t<td>Se ${RESOURCE}</td>\n\t\t</tr>\n\t</tbody>\n</table>\n</blockquote>\n\n<p>&nbsp;</p>\n`,
            validation: partial(['grus', 'høy']),
            type: 'clozedropdown',
            shuffle_options: true,
            is_math: true,
            metadata: { distractor_rationale: '<p>Leire har små porer</p>' },
            stimulus_review: 'Veiledning',
            instructor_stimulus: 'Fasit'
          }
        }
      ])
    ],
    metadata: { author_version: '4.8.1', date_created: 1795000000, created_by: 1, content: 'item' }
  }
}
