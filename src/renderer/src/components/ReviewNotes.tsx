// Copilot's remarks on one task: academic and structural remarks shown apart,
// plus the academic approval and what Copilot changed last time.
import type { ReviewItem, ReviewNotes, Task } from '@shared/model'
import { APPROVAL_LABELS } from '@shared/model'
import { taskKey } from '@shared/ai/review'

const SEVERITY: Record<ReviewItem['severity'], string> = { ok: 'i orden', mindre: 'mindre merknader', alvorlig: 'alvorlige merknader' }

export function severityLabel(s: ReviewItem['severity']): string {
  return SEVERITY[s]
}

/** Approval state of a task, or null if it was never approved */
export function approvalState(item: ReviewItem | undefined, task: Task): { label: string; className: string } | null {
  if (!item?.approval) return null
  if (item.approvalKey && item.approvalKey !== taskKey(task)) return { label: 'Endret etter faglig godkjenning', className: 'changed' }
  return { label: APPROVAL_LABELS[item.approval], className: item.approval }
}

export function ApprovalTag({ item, task }: { item: ReviewItem | undefined; task: Task }) {
  const st = approvalState(item, task)
  if (!st) return null
  return <span className={`tag approval ${st.className}`}>{st.className === 'godkjent' ? '✓ ' : ''}{st.label}</span>
}

function Notes({ title, hint, notes, className }: { title: string; hint: string; notes?: ReviewNotes; className: string }) {
  const has = !!notes && (notes.issues.length > 0 || notes.suggestions.length > 0)
  return (
    <div className={`notes ${className}`}>
      <div className="notes-title">
        <strong>{title}</strong> <span className="muted small">{hint}</span>
      </div>
      {has ? (
        <>
          {notes!.issues.length > 0 && (
            <ul>
              {notes!.issues.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
          {notes!.suggestions.length > 0 && (
            <ul className="note-suggestions">
              {notes!.suggestions.map((x, i) => (
                <li key={i}>Forslag: {x}</li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="muted small">Ingen merknader.</p>
      )}
    </div>
  )
}

export function ReviewNotesView({ item }: { item: ReviewItem }) {
  const other = item.issues.length > 0 || item.suggestions.length > 0
  const sorted = !!item.academic || !!item.structural || !other
  return (
    <div className="review-notes">
      {sorted && (
        <div className="notes-grid">
          <Notes title="Faglig" hint="innhold, korrekthet, fasit" notes={item.academic} className="academic" />
          <Notes title="Oppgavestruktur" hint="type, alternativer, formulering, poeng, WISEflow" notes={item.structural} className="structural" />
        </div>
      )}
      {other && <Notes title={sorted ? 'Andre merknader' : 'Merknader'} hint="ikke sortert av Copilot" notes={{ issues: item.issues, suggestions: item.suggestions }} className="other" />}
      {item.changes && (item.changes.academic.length > 0 || item.changes.structural.length > 0) && (
        <div className="notes changes">
          <div className="notes-title">
            <strong>Copilot endret sist</strong>
          </div>
          <div className="notes-grid">
            <div>
              <div className="small muted">Faglig</div>
              <ul>
                {item.changes.academic.length ? item.changes.academic.map((x, i) => <li key={i}>{x}</li>) : <li className="muted">Ingenting</li>}
              </ul>
            </div>
            <div>
              <div className="small muted">Oppgavestruktur</div>
              <ul>
                {item.changes.structural.length ? item.changes.structural.map((x, i) => <li key={i}>{x}</li>) : <li className="muted">Ingenting</li>}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
