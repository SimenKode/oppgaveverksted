// Searching USN's course plans and reading one, through the public API the
// course plan pages use themselves. Only called when the lecturer searches
// for a course or adds a USN course plan as a source.
import { net } from 'electron'
import { htmlToText } from '../shared/html'
import { parseSearch, planText, rankCourses, USN_API_HOSTS, USN_FACULTIES, type UsnCourse, type UsnSemester } from '../shared/usn'

async function call(path: string, init?: { method: string; body: string }): Promise<unknown> {
  let last: Error | null = null
  // The site picks one of two servers and switches on failure; do the same
  for (const host of [...USN_API_HOSTS].sort(() => Math.random() - 0.5)) {
    try {
      const res = await net.fetch(host + path, {
        method: init?.method ?? 'GET',
        headers: init ? { 'content-type': 'application/json' } : undefined,
        body: init?.body
      })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`USN svarte med feilkode ${res.status}.`)
      const text = await res.text()
      return text ? JSON.parse(text) : null
    } catch (e) {
      last = e as Error
    }
  }
  throw new Error(`Fikk ikke kontakt med USNs emneplaner (${last?.message ?? 'ukjent feil'}).`)
}

const cache = new Map<string, { at: number; list: UsnCourse[] }>()

/** All course plans for one term (every faculty), cached for an hour */
async function termCourses(year: number, semester: UsnSemester): Promise<UsnCourse[]> {
  const key = `${year}_${semester}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 3600_000) return hit.list
  const replies = await Promise.all(
    USN_FACULTIES.map((f) =>
      call('emneplan//', { method: 'POST', body: JSON.stringify({ faculty: f.code, semester, year: String(year), subject: '' }) }).catch(() => null)
    )
  )
  const list = replies.flatMap((r) => parseSearch(r))
  if (list.length) cache.set(key, { at: Date.now(), list })
  return list
}

export async function searchUsnCourses(query: string, year: number, semester: UsnSemester): Promise<UsnCourse[]> {
  return rankCourses(await termCourses(year, semester), query).slice(0, 40)
}

/** Text of one course plan, or null when that version or term does not exist */
export async function readUsnPlan(id: string): Promise<{ title: string; text: string } | null> {
  const json = await call(`emneplan/${encodeURIComponent(id)}`)
  return json ? planText(json, htmlToText) : null
}

/** The newest plan id for a course code and version, e.g. when the chosen term has none */
export async function newestUsnPlan(id: string): Promise<string | null> {
  const json = await call(`emneplan/${encodeURIComponent(id)}/alternativ`)
  return typeof json === 'string' && json ? json : null
}
