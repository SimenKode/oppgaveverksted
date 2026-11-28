import { X } from 'lucide-react'
import { Picture } from '../components/TaskPreview'
import { useRef, useState } from 'react'
import type { ImageLabelPart } from '@shared/model'
import { uid } from '@shared/model'
import type { Patch } from './PartEditor'
import { ImagePicker } from './PartEditor'
import { GrowText } from '../components/GrowText'

type Drag = { id: string; mode: 'move' | 'resize'; startX: number; startY: number; orig: { x: number; y: number; w: number; h: number } }

/** Image with answer boxes the lecturer drags into place and resizes */
export function ImageLabelEditor({ part, patch }: { part: ImageLabelPart; patch: Patch<ImageLabelPart> }) {
  const stage = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [active, setActive] = useState<string | null>(null)

  const onDown = (e: React.PointerEvent, id: string, mode: Drag['mode']) => {
    e.preventDefault()
    e.stopPropagation()
    const c = part.containers.find((x) => x.id === id)!
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setActive(id)
    setDrag({ id, mode, startX: e.clientX, startY: e.clientY, orig: { x: c.x, y: c.y, w: c.w, h: c.h } })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag || !stage.current) return
    const r = stage.current.getBoundingClientRect()
    const dx = ((e.clientX - drag.startX) / r.width) * 100
    const dy = ((e.clientY - drag.startY) / r.height) * 100
    patch((p) => {
      const c = p.containers.find((x) => x.id === drag.id)
      if (!c) return
      if (drag.mode === 'move') {
        c.x = clamp(drag.orig.x + dx, 0, 100 - c.w)
        c.y = clamp(drag.orig.y + dy, 0, 100 - c.h)
      } else {
        c.w = clamp(drag.orig.w + dx, 3, 100 - c.x)
        c.h = clamp(drag.orig.h + dy, 3, 100 - c.y)
      }
    })
  }

  return (
    <div className="field">
      <div className="row">
        <label className="inline">
          Variant
          <select value={part.variant} onChange={(e) => patch((p) => void (p.variant = e.target.value as ImageLabelPart['variant']))}>
            <option value="drag">Dra og slipp</option>
            <option value="dropdown">Rullgardin</option>
            <option value="text">Kandidaten skriver svaret</option>
          </select>
        </label>
        {part.variant === 'drag' && (
          <label className="inline">
            <input type="checkbox" checked={part.shuffle} onChange={(e) => patch((p) => void (p.shuffle = e.target.checked))} /> Stokk om merkelappene
          </label>
        )}
      </div>
      {part.imageDescription && <div className="hint">Bildet skal vise: {part.imageDescription}</div>}
      <ImagePicker image={part.image} onChange={(img) => patch((p) => void (p.image = img))} />
      <div className="muted small">Lag gjerne piler direkte i bildet (f.eks. i Paint). Pil-funksjonen i WISEflow fungerer dårlig.</div>
      {part.image && (
        <div
          className="label-stage"
          ref={stage}
          style={{ width: part.image.width, maxWidth: '100%' }}
          onPointerMove={onMove}
          onPointerUp={() => setDrag(null)}
        >
          <Picture img={part.image} />
          {part.containers.map((c, i) => (
            <div
              key={c.id}
              className={`label-box ${active === c.id ? 'active' : ''}`}
              style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${c.w}%`, height: `${c.h}%` }}
              onPointerDown={(e) => onDown(e, c.id, 'move')}
            >
              <span className="num">{i + 1}</span>
              <span className="ans">{c.answer}</span>
              <span className="handle" onPointerDown={(e) => onDown(e, c.id, 'resize')} />
            </div>
          ))}
        </div>
      )}
      <div className="field-label">Bokser og riktige svar</div>
      <ol className="boxes">
        {part.containers.map((c, i) => (
          <li key={c.id} className={active === c.id ? 'active' : ''} onFocus={() => setActive(c.id)}>
            <GrowText className="box-answer" value={c.answer} placeholder={`Riktig svar i boks ${i + 1}`} onChange={(v) => patch((p) => void (p.containers[i].answer = v))} />
            {part.variant === 'dropdown' && (
              <input
                className="grow"
                value={c.choices.join('; ')}
                placeholder="Gale valg, skilt med semikolon"
                onChange={(e) =>
                  patch(
                    (p) =>
                      void (p.containers[i].choices = e.target.value
                        .split(';')
                        .map((x) => x.trimStart())
                        .filter((x, j, a) => x || j === a.length - 1))
                  )
                }
              />
            )}
            <button className="icon danger" title="Fjern boks" onClick={() => patch((p) => void p.containers.splice(i, 1))}>
              <X size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <button
        onClick={() =>
          patch((p) => {
            const n = p.containers.length
            p.containers.push({ id: uid(), x: 5 + (n % 4) * 24, y: 5 + Math.floor(n / 4) * 14, w: 20, h: 9, answer: '', choices: [] })
          })
        }
      >
        Legg til boks
      </button>
      {part.variant === 'drag' && (
        <label>
          Gale merkelapper (skilt med semikolon)
          <input
            value={part.distractors.join('; ')}
            onChange={(e) =>
              patch(
                (p) =>
                  void (p.distractors = e.target.value
                    .split(';')
                    .map((x) => x.trimStart())
                    .filter((x, j, a) => x || j === a.length - 1))
              )
            }
          />
        </label>
      )}
      <div className="hint">Forfattermanualen anbefaler ingen minuspoeng på merkelappbilder.</div>
    </div>
  )
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}
