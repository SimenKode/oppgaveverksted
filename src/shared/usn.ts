// USN course plans ("emneplaner"). A plan's address names the course code,
// the version ("versjonskode" in FS, the national student system; almost
// always 1), and the term teaching starts:
//   https://www.usn.no/studier/studie-og-emneplaner/#/emne/PB1030_1_2026_HØST
// The page reads its data from USN's public API (s293/s294.usn.no), which
// also searches course plans per faculty and term.

export type UsnSemester = 'HØST' | 'VÅR'

export interface UsnCourseRef {
  code: string
  version: string
  year: number
  semester: UsnSemester
}

export interface UsnCourse extends UsnCourseRef {
  name: string
  credits: string
  faculty: string
}

export const USN_PLAN_PAGE = 'https://www.usn.no/studier/studie-og-emneplaner/#/emne/'
export const USN_API_HOSTS = ['https://s293.usn.no/v2/', 'https://s294.usn.no/v2/']
export const SEMESTER_LABELS: Record<UsnSemester, string> = { HØST: 'Høst', VÅR: 'Vår' }

/** Faculties with course plans (stedkode), from the API's faculty list */
export const USN_FACULTIES: { code: string; name: string }[] = [
  { code: '222_56_0_0', name: 'Fakultet for helse- og sosialvitenskap' },
  { code: '222_57_0_0', name: 'USN Handelshøyskolen' },
  { code: '222_58_0_0', name: 'Fakultet for teknologi, naturvitenskap og maritime fag' },
  { code: '222_59_0_0', name: 'Fakultet for humaniora, idretts- og utdanningsvitenskap' },
  { code: '222_66_0_0', name: 'EVU - Fakultet for helse- og sosialvitenskap' },
  { code: '222_67_0_0', name: 'EVU - Handelshøyskolen' },
  { code: '222_68_0_0', name: 'EVU - Fakultet for teknologi, naturvitenskap og maritime fag' },
  { code: '222_69_0_0', name: 'EVU - Fakultet for humaniora, idretts- og utdanningsvitenskap' },
  { code: '222_21_0_0', name: 'Avdeling for utdanning og studiekvalitet' }
]

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

/** "PB1030_1_2026_HØST" */
export function planId(r: UsnCourseRef): string {
  return `${normalizeCode(r.code)}_${r.version.trim() || '1'}_${r.year}_${r.semester}`
}

/** The address of the course plan page, as USN's own site writes it */
export function planUrl(r: UsnCourseRef): string {
  return USN_PLAN_PAGE + encodeURIComponent(planId(r))
}

/** Read code, version, year and term from a plan address or id; null if it is not one */
export function parsePlan(urlOrId: string): UsnCourseRef | null {
  let s = urlOrId.trim()
  const hash = s.indexOf('#/emne/')
  if (hash >= 0) s = s.slice(hash + 7)
  try {
    s = decodeURIComponent(s)
  } catch {
    /* keep as is */
  }
  const m = s.match(/^([A-ZÆØÅ0-9-]+)_(\d+)_(\d{4})_(HØST|VÅR)$/i)
  if (!m) return null
  return { code: m[1].toUpperCase(), version: m[2], year: Number(m[3]), semester: m[4].toUpperCase() as UsnSemester }
}

/** The term a lecturer most likely writes an exam for: this autumn, or next spring */
export function currentTerm(now = new Date()): { year: number; semester: UsnSemester } {
  const m = now.getMonth()
  if (m <= 5) return { year: now.getFullYear(), semester: 'VÅR' }
  if (m >= 10) return { year: now.getFullYear() + 1, semester: 'VÅR' }
  return { year: now.getFullYear(), semester: 'HØST' }
}

/** "2026 høst" for the project's semester field */
export function termLabel(year: number, semester: UsnSemester): string {
  return `${year} ${SEMESTER_LABELS[semester].toLowerCase()}`
}

type J = Record<string, unknown>
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))

/** Courses in one search reply from POST /v2/emneplan// (Norwegian names first) */
export function parseSearch(json: unknown): UsnCourse[] {
  const out: UsnCourse[] = []
  for (const sted of arr((json as J)?.stedkode)) {
    for (const plan of arr(sted.emneplaninfo)) {
      const data = arr(plan.emneplaninfodata)
      const pick = data.find((d) => d.language === 'B') ?? data[0]
      const m = (pick?.metadatainfo ?? {}) as J
      const ref = parsePlan(str(plan.emneplanid))
      if (!ref) continue
      out.push({ ...ref, name: str(m.emnenavn), credits: str(m.studiepoeng), faculty: str(m.fakultet) })
    }
  }
  return out
}

/** Filter and sort search hits: exact code first, then code prefix, then name */
export function rankCourses(list: UsnCourse[], query: string): UsnCourse[] {
  const q = query.trim().toLowerCase()
  const seen = new Set<string>()
  const unique = list.filter((c) => {
    const k = planId(c)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  const score = (c: UsnCourse): number => {
    const code = c.code.toLowerCase()
    const name = c.name.toLowerCase()
    if (!q) return 3
    if (code === q) return 0
    if (code.startsWith(q)) return 1
    if (name.includes(q) || code.includes(q)) return 2
    return 9
  }
  return unique
    .map((c) => ({ c, s: score(c) }))
    .filter((x) => x.s < 9)
    .sort((a, b) => a.s - b.s || a.c.code.localeCompare(b.c.code, 'nb'))
    .map((x) => x.c)
}

/** Readable text of a course plan from GET /v2/emneplan/<id> (Norwegian if present) */
export function planText(json: unknown, htmlToText: (h: string) => string): { title: string; text: string } | null {
  const data = arr((json as J)?.emneplandata)
  const pick = data.find((d) => d.language === 'B') ?? data[0]
  const m = (pick?.metadata ?? null) as J | null
  if (!m) return null
  const head = [
    str(m.overskrift) || `Emneplan for ${str(m.emnenavn)}`,
    `Emnekode: ${str(m.emnekode)}`,
    m.studiepoeng ? `Studiepoeng: ${str(m.studiepoeng)}` : '',
    m.appliesto ? str(m.appliesto) : '',
    m.studienivaa ? `Studienivå: ${str(m.studienivaa)}` : ''
  ].filter(Boolean)
  const body = htmlToText(str(m.infotyper))
  return { title: `${str(m.emnekode)} ${str(m.emnenavn)}`.trim(), text: [...head, '', body].join('\n').trim() }
}
