// Pick a USN course: search by code or name for a term, or type the code,
// and get the right course plan address built.
import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { currentTerm, parsePlan, planId, planUrl, SEMESTER_LABELS, type UsnCourse, type UsnSemester } from '@shared/usn'
import { errorText } from '../errors'

export interface PickedCourse {
  url: string
  code: string
  name: string
  year: number
  semester: UsnSemester
}

export function UsnCoursePicker({ initialCode, onPick }: { initialCode: string; onPick: (c: PickedCourse) => void }) {
  const now = currentTerm()
  const [query, setQuery] = useState(initialCode)
  const [year, setYear] = useState(now.year)
  const [semester, setSemester] = useState<UsnSemester>(now.semester)
  const [version, setVersion] = useState('1')
  const [hits, setHits] = useState<UsnCourse[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offer, setOffer] = useState<{ id: string; text: string } | null>(null)
  const seq = useRef(0)
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: thisYear + 2 - 2014 }, (_, i) => thisYear + 1 - i)

  async function search(q = query) {
    const my = ++seq.current
    setBusy(true)
    setError('')
    setOffer(null)
    try {
      const list = await window.api.searchUsnCourses(q, year, semester)
      if (my === seq.current) setHits(list)
    } catch (e) {
      if (my === seq.current) setError(errorText(e))
    } finally {
      if (my === seq.current) setBusy(false)
    }
  }

  // Search as the lecturer types (the term's list is fetched once, then filtered)
  useEffect(() => {
    if (query.trim().length < 2) return
    const t = setTimeout(() => void search(), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, year, semester])

  const code = query.trim().toUpperCase()
  const looksLikeCode = /^[A-ZÆØÅ0-9-]{3,}\d/.test(code)
  const built = looksLikeCode ? planUrl({ code, version, year, semester }) : ''

  function pick(c: { code: string; version: string; year: number; semester: UsnSemester; name: string }) {
    onPick({ url: planUrl(c), code: c.code, name: c.name, year: c.year, semester: c.semester })
  }

  async function useTyped() {
    setError('')
    setOffer(null)
    const exact = hits?.find((h) => h.code === code && h.version === version)
    if (exact) return pick(exact)
    // Not in this term's list: point to the newest plan for the course, if any
    try {
      const newest = await window.api.newestUsnPlan(planId({ code, version, year, semester }))
      const ref = newest ? parsePlan(newest) : null
      if (ref && planId(ref) !== planId({ code, version, year, semester })) {
        setOffer({ id: newest!, text: `USN har ingen emneplan for ${code} ${SEMESTER_LABELS[semester].toLowerCase()} ${year}. Den nyeste er fra ${SEMESTER_LABELS[ref.semester].toLowerCase()} ${ref.year}.` })
        return
      }
    } catch {
      /* use the address as typed */
    }
    pick({ code, version, year, semester, name: '' })
  }

  return (
    <div className="usn-picker">
      <div className="usn-picker-row">
        <label className="grow">
          Emnekode eller navn
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void search()} placeholder="For eksempel PB1030 eller geoteknikk" />
        </label>
        <label>
          År
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          Semester
          <select value={semester} onChange={(e) => setSemester(e.target.value as UsnSemester)}>
            <option value="HØST">Høst</option>
            <option value="VÅR">Vår</option>
          </select>
        </label>
        <button onClick={() => void search()} disabled={busy}>
          <Search size={15} aria-hidden="true" /> Søk
        </button>
      </div>
      <p className="muted small">
        Året og semesteret er når undervisningen starter. Emneplanen for neste semester kommer vanligvis ut i løpet av inneværende semester.
      </p>
      {busy && <p className="muted">Henter emneplaner fra USN</p>}
      {error && <div className="error">{error}</div>}
      {hits && !busy && hits.length === 0 && (
        <p className="muted">
          Fant ingen emneplaner for «{query.trim()}» {SEMESTER_LABELS[semester].toLowerCase()} {year}. Prøv et annet semester, eller skriv emnekoden og bruk den.
        </p>
      )}
      {hits && hits.length > 0 && (
        <ul className="usn-hits">
          {hits.map((h) => (
            <li key={planId(h)}>
              <div className="grow">
                <strong>{h.code}</strong> {h.name}
                <div className="muted small">
                  {h.credits && `${h.credits.replace('.', ',')} studiepoeng · `}
                  {SEMESTER_LABELS[h.semester]} {h.year}
                  {h.version !== '1' && ` · versjon ${h.version}`}
                  {h.faculty && ` · ${h.faculty}`}
                </div>
              </div>
              <button className="primary" onClick={() => pick(h)}>
                Bruk dette emnet
              </button>
            </li>
          ))}
        </ul>
      )}
      {looksLikeCode && (
        <details className="usn-manual">
          <summary>Bygg lenken selv</summary>
          <div className="usn-picker-row">
            <label>
              Versjon
              <input value={version} onChange={(e) => setVersion(e.target.value.replace(/\D/g, '') || '1')} className="short" />
            </label>
            <span className="muted small grow">
              Versjonen er emneplanens versjonsnummer i Felles studentsystem (FS), tallet etter emnekoden i lenken. Den er nesten alltid 1, og blir 2 når et emne
              endres mye.
            </span>
          </div>
          <div className="usn-url">{built}</div>
          <div className="row end">
            <button onClick={() => void useTyped()}>Bruk denne lenken</button>
          </div>
        </details>
      )}
      {offer && (
        <div className="warnings">
          <p>{offer.text}</p>
          <div className="row end">
            <button
              className="primary"
              onClick={() => {
                const r = parsePlan(offer.id)!
                pick({ ...r, name: '' })
              }}
            >
              Bruk den nyeste
            </button>
            <button onClick={() => pick({ code, version, year, semester, name: '' })}>Bruk lenken likevel</button>
          </div>
        </div>
      )}
    </div>
  )
}
