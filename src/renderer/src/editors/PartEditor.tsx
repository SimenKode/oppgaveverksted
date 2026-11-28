import { ArrowDown, ArrowUp, X } from 'lucide-react'
import type { Draft } from 'immer'
import type {
  ClassificationPart,
  ClozePart,
  DrawingPart,
  EssayPart,
  FileUploadPart,
  ImageLabelPart,
  McqPart,
  Part,
  PassagePart
} from '@shared/model'
import { AUTO_SCORED, clozeSlots, correctCount, TYPE_LABELS, uid } from '@shared/model'
import { describeScoring, scoringFor } from '@shared/scoring'
import { RichText } from '../components/RichText'
import { NumberInput } from '../components/NumberInput'
import { GrowText } from '../components/GrowText'
import { ImageLabelEditor } from './ImageLabelEditor'
import { useApp } from '../state'

export type Patch<P extends Part = Part> = (recipe: (p: Draft<P>) => void) => void

export function PartEditor({ part, patch }: { part: Part; patch: Patch }) {
  return (
    <div className="part-editor">
      {part.type === 'passage' ? (
        <PassageEditor part={part} patch={patch as Patch<PassagePart>} />
      ) : part.type === 'raw' ? (
        <p className="muted">
          Denne delen er av WISEflow-typen «{part.learnosityType}», som ikke kan redigeres her. Den blir med uendret når du eksporterer til WISEflow, men hoppes over i
          Canvas og Word.
        </p>
      ) : (
        <>
          <div className="field">
            <div className="field-label">Oppgavetekst</div>
            <RichText value={part.stimulus} onChange={(v) => patch((p) => void (p.stimulus = v))} placeholder="Det kandidaten skal svare på" />
          </div>
          {part.type === 'mcq' && <McqEditor part={part} patch={patch as Patch<McqPart>} />}
          {(part.type === 'essay' || part.type === 'mathessay' || part.type === 'chemessay') && <EssayEditor part={part} patch={patch as Patch<EssayPart>} />}
          {part.type === 'classification' && <ClassificationEditor part={part} patch={patch as Patch<ClassificationPart>} />}
          {part.type === 'cloze' && <ClozeEditor part={part} patch={patch as Patch<ClozePart>} />}
          {part.type === 'imagelabel' && <ImageLabelEditor part={part} patch={patch as Patch<ImageLabelPart>} />}
          {part.type === 'drawing' && <DrawingEditor part={part} patch={patch as Patch<DrawingPart>} />}
          {part.type === 'fileupload' && <FileUploadEditor part={part} patch={patch as Patch<FileUploadPart>} />}
          <ScoringRow part={part} patch={patch} />
          <div className="field">
            <div className="field-label">
              Fasit / sensorveiledning <span className="muted small">(«Kommentar for forfattere» i WISEflow. Vises aldri for kandidaten.)</span>
            </div>
            <RichText value={part.answerKey} onChange={(v) => patch((p) => void (p.answerKey = v))} placeholder="Løsningsforslag og hva som gir uttelling" />
          </div>
        </>
      )}
    </div>
  )
}

function ScoringRow({ part, patch }: { part: Part; patch: Patch }) {
  const rule = scoringFor(part)
  const auto = AUTO_SCORED.includes(part.type)
  return (
    <div className="scoring row">
      <label className="inline">
        Maks poeng
        <NumberInput value={part.points} min={0} step={0.25} onChange={(v) => patch((p) => void (p.points = v))} />
      </label>
      <span className="muted small grow">{describeScoring(part)}</span>
      {auto && rule && (
        <label className="inline small" title="Overstyr minuspoengene som poengreglene gir">
          Minuspoeng
          <NumberInput
            value={part.penalty ?? rule.penalty}
            min={0}
            step={0.25}
            onChange={(v) => patch((p) => void (p.penalty = v))}
          />
          {part.penalty !== undefined && (
            <button className="link" onClick={() => patch((p) => void (p.penalty = undefined))}>
              Bruk regelen
            </button>
          )}
        </label>
      )}
    </div>
  )
}

function McqEditor({ part, patch }: { part: McqPart; patch: Patch<McqPart> }) {
  const { project } = useApp()
  const n = correctCount(part)
  const want = n + project.order.wrongOptionsExtra
  const move = (i: number, dir: -1 | 1) =>
    patch((p) => {
      const j = i + dir
      if (j < 0 || j >= p.options.length) return
      ;[p.options[i], p.options[j]] = [p.options[j], p.options[i]]
    })
  return (
    <div className="field">
      <div className="field-label">
        Alternativer{' '}
        <span className={`small ${part.options.length >= want ? 'muted' : 'warn'}`}>
          {n} riktige, {part.options.length - n} gale. Anbefalt: {want} alternativer (n + {project.order.wrongOptionsExtra}).
        </span>
      </div>
      <ol className="options">
        {part.options.map((o, i) => (
          <li key={o.id} className={o.correct ? 'correct' : ''}>
            <span className="letter">{String.fromCharCode(65 + i)}</span>
            <label className="inline correct-box" title="Riktig svar">
              <input type="checkbox" checked={o.correct} onChange={(e) => patch((p) => void (p.options[i].correct = e.target.checked))} />
              Riktig
            </label>
            <div className="grow">
              <RichText compact value={o.text} placeholder="Alternativ" onChange={(v) => patch((p) => void (p.options[i].text = v))} />
              <GrowText
                className="rationale"
                value={o.rationale ?? ''}
                placeholder="Begrunnelse (bare for deg og kvalitetskontrollen)"
                onChange={(v) => patch((p) => void (p.options[i].rationale = v || undefined))}
              />
            </div>
            <button className="icon" title="Flytt opp" onClick={() => move(i, -1)}>
              <ArrowUp size={15} aria-hidden="true" />
            </button>
            <button className="icon" title="Flytt ned" onClick={() => move(i, 1)}>
              <ArrowDown size={15} aria-hidden="true" />
            </button>
            <button className="icon danger" title="Fjern" onClick={() => patch((p) => void p.options.splice(i, 1))}>
              <X size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <div className="row">
        <button onClick={() => patch((p) => void p.options.push({ id: uid(), text: '', correct: false }))}>Legg til alternativ</button>
        <label className="inline">
          <input type="checkbox" checked={part.shuffle} onChange={(e) => patch((p) => void (p.shuffle = e.target.checked))} /> Stokk om alternativene
        </label>
        <label className="inline">
          <input type="checkbox" checked={part.announceCorrectCount} onChange={(e) => patch((p) => void (p.announceCorrectCount = e.target.checked))} /> Skriv «({n}{' '}
          {n === 1 ? 'rett svar' : 'rette svar'})» i oppgaveteksten
        </label>
      </div>
    </div>
  )
}

function EssayEditor({ part, patch }: { part: EssayPart; patch: Patch<EssayPart> }) {
  return (
    <div className="row field">
      <label className="inline">
        Ordgrense
        <NumberInput value={part.maxWords} min={0} step={10} onChange={(v) => patch((p) => void (p.maxWords = v))} />
        <span className="muted small">0 = ingen grense</span>
      </label>
      <label className="inline">
        <input type="checkbox" checked={part.showWordCount} onChange={(e) => patch((p) => void (p.showWordCount = e.target.checked))} /> Vis ordtelling
      </label>
      <span className="muted small">Innlevering over ordgrensen er alltid tillatt (anbefalt i forfattermanualen).</span>
    </div>
  )
}

function ListEditor({ label, items, onChange, add }: { label: string; items: string[]; onChange: (items: string[]) => void; add: string }) {
  return (
    <div className="list-editor">
      <div className="field-label">{label}</div>
      {items.map((v, i) => (
        <div key={i} className="row">
          <GrowText className="grow" value={v} onChange={(nv) => onChange(items.map((x, j) => (j === i ? nv : x)))} />
          <button className="icon danger" title="Fjern" onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button onClick={() => onChange([...items, ''])}>{add}</button>
    </div>
  )
}

function ClassificationEditor({ part, patch }: { part: ClassificationPart; patch: Patch<ClassificationPart> }) {
  const cols = Math.max(1, part.columns.length)
  const rows = Math.max(1, part.rows.length)
  const cellName = (c: number) => {
    const col = part.columns[c % cols] || `Kolonne ${(c % cols) + 1}`
    return part.rows.length ? `${part.rows[Math.floor(c / cols)] || `Rad ${Math.floor(c / cols) + 1}`} / ${col}` : col
  }
  const cellOf = (id: string) => part.cells.findIndex((ids) => ids.includes(id))
  // Keep the cell array in step with the grid when rows/columns change
  const resize = (p: Draft<ClassificationPart>, newCols: string[], newRows: string[]) => {
    const oc = Math.max(1, p.columns.length)
    const nc = Math.max(1, newCols.length)
    const nr = Math.max(1, newRows.length)
    const next: string[][] = Array.from({ length: nc * nr }, () => [])
    p.cells.forEach((ids, c) => {
      const r = Math.floor(c / oc)
      const col = c % oc
      if (r < nr && col < nc) next[r * nc + col] = [...ids]
    })
    p.columns = newCols
    p.rows = newRows
    p.cells = next
  }
  return (
    <div className="field">
      <div className="grid2">
        <ListEditor label="Kolonner" items={part.columns} add="Legg til kolonne" onChange={(v) => patch((p) => resize(p, v, [...p.rows]))} />
        <ListEditor label="Rader (valgfritt)" items={part.rows} add="Legg til rad" onChange={(v) => patch((p) => resize(p, [...p.columns], v))} />
      </div>
      <div className="field-label">Elementer og fasit</div>
      <table className="class-items">
        <tbody>
          {part.items.map((it, i) => (
            <tr key={it.id}>
              <td className="grow">
                <GrowText value={it.text} placeholder="Element" onChange={(v) => patch((p) => void (p.items[i].text = v))} />
              </td>
              <td>
                <select
                  value={cellOf(it.id)}
                  onChange={(e) =>
                    patch((p) => {
                      const target = Number(e.target.value)
                      p.cells = p.cells.map((ids) => ids.filter((x) => x !== it.id))
                      if (target >= 0) p.cells[target].push(it.id)
                    })
                  }
                >
                  <option value={-1}>Feil element (hører ikke hjemme noe sted)</option>
                  {Array.from({ length: cols * rows }, (_, c) => (
                    <option key={c} value={c}>
                      {cellName(c)}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <button
                  className="icon danger"
                  title="Fjern"
                  onClick={() =>
                    patch((p) => {
                      p.items.splice(i, 1)
                      p.cells = p.cells.map((ids) => ids.filter((x) => x !== it.id))
                    })
                  }
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button onClick={() => patch((p) => void p.items.push({ id: uid(), text: '' }))}>Legg til element</button>
        <label className="inline">
          <input type="checkbox" checked={part.shuffle} onChange={(e) => patch((p) => void (p.shuffle = e.target.checked))} /> Stokk om elementene
        </label>
      </div>
      <ClassificationPreview part={part} />
    </div>
  )
}

function ClassificationPreview({ part }: { part: ClassificationPart }) {
  const cols = Math.max(1, part.columns.length)
  const rows = Math.max(1, part.rows.length)
  const text = (id: string) => part.items.find((i) => i.id === id)?.text ?? ''
  const placed = new Set(part.cells.flat())
  const wrong = part.items.filter((i) => !placed.has(i.id))
  return (
    <div className="class-preview">
      <div className="muted small">Fasit slik den blir:</div>
      <table>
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
                <td key={c}>{(part.cells[r * cols + c] ?? []).map(text).join(', ')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {wrong.length > 0 && <div className="muted small">Feil elementer: {wrong.map((w) => w.text).join(', ')}</div>}
    </div>
  )
}

function ClozeEditor({ part, patch }: { part: ClozePart; patch: Patch<ClozePart> }) {
  const slots = clozeSlots(part.text)
  const dropdown = part.variant === 'dropdown'
  return (
    <div className="field">
      <label className="inline">
        Kandidaten
        <select value={part.variant} onChange={(e) => patch((p) => void (p.variant = e.target.value as ClozePart['variant']))}>
          <option value="text">skriver svaret</option>
          <option value="dropdown">velger fra rullgardin</option>
        </select>
      </label>
      <div className="field-label">
        Tekst med felt{' '}
        <span className="muted small">
          {dropdown
            ? 'Skriv riktig svar først, så de gale valgene, skilt med |: «Vann koker ved [[100|50|150]] °C.» Eller marker et ord og trykk på svarfelt-knappen.'
            : 'Skriv svaret i doble hakeparenteser: «Vann koker ved [[100]] °C.» Eller marker et ord og trykk på svarfelt-knappen.'}
        </span>
      </div>
      <RichText
        value={part.text}
        onChange={(v) => patch((p) => void (p.text = v))}
        blanks={part.variant}
        label="Tekst med felt"
        placeholder={dropdown ? 'Vann koker ved [[100|50|150]] °C.' : 'Vann koker ved [[100]] °C.'}
      />
      <div className="muted small">
        {slots.length} felt:{' '}
        {slots
          .map((s, i) => `${i + 1}) ${s.answer || '(tomt)'}${dropdown ? ` (gale: ${s.choices.join(', ') || 'ingen'})` : ''}`)
          .join('  ')}
      </div>
      {!dropdown && (
        <label className="inline">
          <input type="checkbox" checked={part.caseSensitive} onChange={(e) => patch((p) => void (p.caseSensitive = e.target.checked))} /> Skill mellom store og
          små bokstaver
        </label>
      )}
    </div>
  )
}

function DrawingEditor({ part, patch }: { part: DrawingPart; patch: Patch<DrawingPart> }) {
  return (
    <div className="field">
      <div className="field-label">Bakgrunnsbilde (valgfritt)</div>
      {part.imageDescription && <div className="hint">Copilot foreslår: {part.imageDescription}</div>}
      <ImagePicker image={part.image} onChange={(img) => patch((p) => void (p.image = img))} />
      <div className="row">
        <label className="inline">
          Linjebredde (px)
          <NumberInput value={part.lineWidth} min={1} step={1} onChange={(v) => patch((p) => void (p.lineWidth = v))} />
        </label>
        <span>Farger:</span>
        {part.lineColors.map((c, i) => (
          <span key={i} className="color">
            <input type="color" value={c} onChange={(e) => patch((p) => void (p.lineColors[i] = e.target.value))} />
            {part.lineColors.length > 1 && (
              <button className="icon danger" title="Fjern fargen" onClick={() => patch((p) => void p.lineColors.splice(i, 1))}>
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        <button onClick={() => patch((p) => void p.lineColors.push('#c62828'))}>Legg til farge</button>
      </div>
    </div>
  )
}

export function ImagePicker({ image, onChange }: { image: DrawingPart['image']; onChange: (img: DrawingPart['image']) => void }) {
  async function pick() {
    const res = await window.api.pickImage()
    if (!res) return
    const size = await new Promise<{ w: number; h: number }>((resolve) => {
      const im = new Image()
      im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight })
      im.onerror = () => resolve({ w: 800, h: 600 })
      im.src = res.dataUrl
    })
    // WISEflow: do not exceed 800 px width (laptop screens cut it off)
    const width = Math.min(800, size.w)
    onChange({ src: res.dataUrl, width, height: Math.round((size.h * width) / size.w), alt: res.name.replace(/\.\w+$/, '') })
  }
  return (
    <div className="row">
      {image ? <img className="thumb" src={image.src} alt={image.alt} /> : <span className="muted">Ingen bilde</span>}
      <button onClick={pick}>{image ? 'Bytt bilde' : 'Velg bilde'}</button>
      {image && (
        <>
          <input className="grow" value={image.alt} placeholder="Alternativ tekst" onChange={(e) => onChange({ ...image, alt: e.target.value })} />
          <label className="inline small">
            Bredde
            <NumberInput
              value={image.width}
              min={50}
              max={800}
              step={10}
              onChange={(v) => onChange({ ...image, width: v, height: Math.round((image.height * v) / image.width) })}
            />
          </label>
          <button className="danger" onClick={() => onChange(null)}>
            Fjern
          </button>
        </>
      )}
    </div>
  )
}

function FileUploadEditor({ part, patch }: { part: FileUploadPart; patch: Patch<FileUploadPart> }) {
  return (
    <div className="field">
      <label className="inline">
        Maks antall filer
        <NumberInput value={part.maxFiles} min={1} step={1} onChange={(v) => patch((p) => void (p.maxFiles = v))} />
      </label>
      <div className="hint">Filopplasting virker ikke med Lockdown Browser. For innleveringer er FLOWassign bedre egnet.</div>
    </div>
  )
}

function PassageEditor({ part, patch }: { part: PassagePart; patch: Patch<PassagePart> }) {
  return (
    <div className="field">
      <label>
        Overskrift
        <input value={part.heading} onChange={(e) => patch((p) => void (p.heading = e.target.value))} />
      </label>
      <div className="field-label">Innhold</div>
      <RichText value={part.stimulus} onChange={(v) => patch((p) => void (p.stimulus = v))} minHeight={100} placeholder="Felles informasjon for deloppgavene" />
      <div className="muted small">Passasjen gir ingen poeng. Den vises øverst, over deloppgavene.</div>
    </div>
  )
}

export function typeLabel(p: Part): string {
  if (p.type === 'imagelabel')
    return `${TYPE_LABELS.imagelabel} (${p.variant === 'drag' ? 'dra og slipp' : p.variant === 'dropdown' ? 'rullgardin' : 'skriv svaret'})`
  if (p.type === 'cloze' && p.variant === 'dropdown') return `${TYPE_LABELS.cloze} (rullgardin)`
  return TYPE_LABELS[p.type]
}
