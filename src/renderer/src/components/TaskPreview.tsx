// Reading view: a task as the candidate sees it, with the answer key and
// points kept clearly apart (they are only for the examiner).
import type { ClassificationPart, ClozePart, ImageLabelPart, McqPart, Part, Task } from '@shared/model'
import { clozeSlots, correctCount, labelPool, mcqStimulus, taskPoints } from '@shared/model'
import { escapeHtml, toHtml } from '@shared/html'
import { describeScoring, fmt } from '@shared/scoring'
import { typeLabel } from '../editors/PartEditor'
import { renderMathInHtml } from '../lib/math'

/** HTML from the project; the window's content security policy stops scripts, this keeps the markup tidy */
function Html({ html, className }: { html: string; className?: string }) {
  const clean = toHtml(html).replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
  return <div className={className ?? 'rich'} dangerouslySetInnerHTML={{ __html: renderMathInHtml(clean) }} />
}

const letter = (i: number) => String.fromCharCode(65 + i)

export function TaskPreview({ task, number, showKey }: { task: Task; number: number; showKey: boolean }) {
  const multi = task.parts.length > 1
  let sub = 0
  return (
    <div className="preview">
      <div className="preview-head">
        <h2>
          Oppgave {number}
          {task.title ? `: ${task.title}` : ''}
        </h2>
        <span className="points-badge">{fmt(taskPoints(task))} poeng</span>
      </div>
      {task.parts.map((p) => {
        const label = multi && p.type !== 'passage' ? `${String.fromCharCode(97 + sub++)})` : ''
        return (
          <section key={p.id} className="preview-part">
            <div className="candidate">
              <div className="part-label">
                {label && <strong>{label} </strong>}
                <span className="muted small">{typeLabel(p)}</span>
                {p.type !== 'passage' && <span className="muted small"> · {fmt(p.points)} poeng</span>}
              </div>
              <CandidateView part={p} />
            </div>
            {showKey && p.type !== 'passage' && p.type !== 'raw' && (
              <div className="key">
                <div className="key-label">Fasit og poeng · bare for sensor</div>
                <KeyView part={p} />
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function CandidateView({ part }: { part: Part }) {
  switch (part.type) {
    case 'passage':
      return (
        <div className="passage">
          {part.heading && <h3>{part.heading}</h3>}
          <Html html={part.stimulus} />
        </div>
      )
    case 'raw':
      return <p className="muted">WISEflow-typen «{part.learnosityType}» kan ikke vises her, men blir med uendret til WISEflow.</p>
    case 'mcq':
      return <McqView part={part} />
    case 'essay':
    case 'mathessay':
    case 'chemessay':
      return (
        <>
          <Html html={part.stimulus} />
          <div className="answer-box">
            {part.type === 'mathessay' ? 'Svarfelt med formelverktøy' : part.type === 'chemessay' ? 'Svarfelt med kjemiverktøy' : 'Svarfelt'}
            {part.maxWords > 0 && <span className="muted"> · maks {part.maxWords} ord</span>}
          </div>
        </>
      )
    case 'classification':
      return <ClassificationView part={part} />
    case 'cloze':
      return (
        <>
          <Html html={part.stimulus} />
          <ClozeView part={part} />
        </>
      )
    case 'imagelabel':
      return <ImageLabelView part={part} />
    case 'drawing':
      return (
        <>
          <Html html={part.stimulus} />
          {part.image ? (
            <div className="drawing-frame">
              <img src={part.image.src} alt={part.image.alt} />
            </div>
          ) : (
            <div className="answer-box tall">Tegneflate{part.imageDescription ? '' : ' uten bakgrunnsbilde'}</div>
          )}
          {!part.image && part.imageDescription && <p className="missing">Bakgrunnsbildet mangler. Det skal vise: {part.imageDescription}</p>}
        </>
      )
    case 'fileupload':
      return (
        <>
          <Html html={part.stimulus} />
          <div className="answer-box">
            Last opp fil{part.maxFiles > 1 ? `er (høyst ${part.maxFiles})` : ''}
          </div>
        </>
      )
  }
}

function McqView({ part }: { part: McqPart }) {
  const several = correctCount(part) > 1
  return (
    <>
      <Html html={mcqStimulus(part)} />
      <ul className="pv-options">
        {part.options.map((o, i) => (
          <li key={o.id}>
            <span className={several ? 'mark-box' : 'mark-circle'} aria-hidden="true" />
            <span className="letter">{letter(i)}</span>
            <Html html={o.text} className="option-html" />
          </li>
        ))}
      </ul>
    </>
  )
}

function ClassificationView({ part }: { part: ClassificationPart }) {
  const cols = Math.max(1, part.columns.length)
  const rows = Math.max(1, part.rows.length)
  return (
    <>
      <Html html={part.stimulus} />
      <table className="class-table">
        <thead>
          <tr>
            {part.rows.length > 0 && <th />}
            {Array.from({ length: cols }, (_, c) => (
              <th key={c}>{part.columns[c]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {part.rows.length > 0 && <th>{part.rows[r]}</th>}
              {Array.from({ length: cols }, (_, c) => (
                <td key={c} className="drop" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pool">
        {part.items.map((it) => (
          <span key={it.id} className="chip">
            {it.text}
          </span>
        ))}
      </div>
    </>
  )
}

/** Cloze text with each blank shown as an empty box (or a drop-down) */
function ClozeView({ part }: { part: ClozePart }) {
  let n = 0
  const html = escapeHtml(part.text)
    .replace(/\[\[(.+?)\]\]/g, () => {
      n++
      return part.variant === 'dropdown' ? `<span class="blank select">${n} ▾</span>` : `<span class="blank">${n}</span>`
    })
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('')
  return <div className="rich cloze-text" dangerouslySetInnerHTML={{ __html: html }} />
}

function ImageLabelView({ part }: { part: ImageLabelPart }) {
  const pool = part.variant === 'drag' ? labelPool(part) : []
  return (
    <>
      <Html html={part.stimulus} />
      {part.image ? (
        <div className="label-image">
          <img src={part.image.src} alt={part.image.alt} />
          {part.containers.map((c, i) => (
            <span key={c.id} className="label-spot" style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${c.w}%`, height: `${c.h}%` }}>
              {i + 1}
              {part.variant === 'dropdown' ? ' ▾' : ''}
            </span>
          ))}
        </div>
      ) : (
        <p className="missing">Bildet mangler{part.imageDescription ? `. Det skal vise: ${part.imageDescription}` : '.'}</p>
      )}
      {pool.length > 0 && (
        <div className="pool">
          {pool.map((l) => (
            <span key={l} className="chip">
              {l}
            </span>
          ))}
        </div>
      )}
    </>
  )
}

function KeyView({ part }: { part: Part }) {
  return (
    <>
      <p className="scoring">
        <strong>{fmt(part.points)} poeng.</strong> {describeScoring(part)}
      </p>
      {part.type === 'mcq' && (
        <ul className="key-options">
          {part.options.map((o, i) => (
            <li key={o.id} className={o.correct ? 'right' : 'wrong'}>
              <strong>
                {letter(i)} {o.correct ? 'Riktig' : 'Galt'}
              </strong>
              {o.rationale ? `: ${o.rationale}` : ''}
            </li>
          ))}
        </ul>
      )}
      {part.type === 'classification' && <ClassificationKey part={part} />}
      {part.type === 'cloze' && (
        <ol className="key-list">
          {clozeSlots(part.text).map((s, i) => (
            <li key={i}>
              <strong>{s.answer}</strong>
              {s.choices.length > 0 && <span className="muted"> (gale valg: {s.choices.join(', ')})</span>}
            </li>
          ))}
        </ol>
      )}
      {part.type === 'imagelabel' && (
        <>
          <ol className="key-list">
            {part.containers.map((c) => (
              <li key={c.id}>
                <strong>{c.answer}</strong>
                {part.variant === 'dropdown' && c.choices.length > 0 && <span className="muted"> (valg: {c.choices.join(', ')})</span>}
              </li>
            ))}
          </ol>
          {part.variant === 'drag' && part.distractors.length > 0 && <p className="muted">Feil merkelapper: {part.distractors.join(', ')}</p>}
        </>
      )}
      {part.answerKey.trim() ? <Html html={part.answerKey} /> : <p className="missing">Fasit eller sensorveiledning mangler.</p>}
    </>
  )
}

function ClassificationKey({ part }: { part: ClassificationPart }) {
  const cols = Math.max(1, part.columns.length)
  const text = (id: string) => part.items.find((i) => i.id === id)?.text ?? ''
  const placed = new Set(part.cells.flat())
  const wrong = part.items.filter((i) => !placed.has(i.id))
  return (
    <>
      <ul className="key-list plain">
        {part.cells.map((ids, k) =>
          ids.length ? (
            <li key={k}>
              <strong>
                {part.rows.length ? `${part.rows[Math.floor(k / cols)]} / ` : ''}
                {part.columns[k % cols]}:
              </strong>{' '}
              {ids.map(text).join(', ')}
            </li>
          ) : null
        )}
      </ul>
      {wrong.length > 0 && <p className="muted">Hører ikke til noen kategori (blir liggende uplassert): {wrong.map((w) => w.text).join(', ')}</p>}
    </>
  )
}
