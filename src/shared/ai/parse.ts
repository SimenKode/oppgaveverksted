// Finding and repairing the JSON in a reply copied from Copilot.
// Copilot's copy button gives Markdown: prose, then ```json ... ```.
// Sometimes the fence is missing, quotes are typographic, or there are
// trailing commas. We try the cleanest candidate first and repair stepwise.

export type ReplyKind = 'oppgaver' | 'kontroll'

export interface ParsedReply {
  kind: ReplyKind | null
  json: unknown
}

/** The marker every reply must carry, so the clipboard watcher knows it is ours */
export const MARKER_KEY = 'oppgaveverksted'

function candidates(text: string): string[] {
  const out: string[] = []
  const fence = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g
  for (const m of text.matchAll(fence)) out.push(m[1])
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first >= 0 && last > first) out.push(text.slice(first, last + 1))
  // Sort: candidates that contain the marker first, then longest
  return [...new Set(out)].sort((a, b) => {
    const ma = a.includes(MARKER_KEY) ? 1 : 0
    const mb = b.includes(MARKER_KEY) ? 1 : 0
    return mb - ma || b.length - a.length
  })
}

function repairs(src: string): string[] {
  const steps: string[] = [src]
  let s = src.replace(/^﻿/, '')
  // Typographic double quotes used as JSON quotes (outside of words)
  s = s.replace(/[“”„‟]/g, '"')
  steps.push(s)
  // Trailing commas
  s = s.replace(/,(\s*[}\]])/g, '$1')
  steps.push(s)
  // Line comments outside strings (rough)
  s = s.replace(/^\s*\/\/.*$/gm, '')
  steps.push(s)
  // Raw newlines inside strings → \n
  s = escapeNewlinesInStrings(s)
  steps.push(s)
  return steps
}

function escapeNewlinesInStrings(s: string): string {
  let out = ''
  let inStr = false
  let esc = false
  for (const ch of s) {
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      else if (ch === '\n') {
        out += '\\n'
        continue
      } else if (ch === '\r') continue
      else if (ch === '\t') {
        out += '\\t'
        continue
      }
    } else if (ch === '"') inStr = true
    out += ch
  }
  return out
}

export function extractJson(text: string): unknown {
  let lastErr: unknown = null
  for (const c of candidates(text)) {
    for (const r of repairs(c)) {
      try {
        return JSON.parse(r)
      } catch (e) {
        lastErr = e
      }
    }
  }
  throw new Error(
    lastErr
      ? `Fant ikke gyldig JSON i svaret (${(lastErr as Error).message}). Be Copilot om å svare med én JSON-kodeblokk.`
      : 'Fant ingen JSON i svaret fra Copilot. Se svaret i Copilot: kanskje stiller den et spørsmål, eller den har svart med noe annet enn en kodeblokk. Trykk «Prøv igjen». Kopierer du selv, bruk kopier-knappen under hele svaret.'
  )
}

export function replyKind(json: unknown): ReplyKind | null {
  if (!json || typeof json !== 'object') return null
  const o = json as Record<string, unknown>
  const m = String(o[MARKER_KEY] ?? '').toLowerCase()
  if (m.startsWith('oppgave')) return 'oppgaver'
  if (m.startsWith('kontroll') || m.startsWith('godkjenn')) return 'kontroll'
  if (Array.isArray(o.oppgaver) && o.oppgaver.some((t) => t && typeof t === 'object' && ('deler' in t || 'type' in t)))
    return 'oppgaver'
  if ('helhetsvurdering' in o) return 'kontroll'
  return null
}

/** Our own prompt (it contains the JSON template) must never be read as a reply */
export function isOwnPrompt(text: string): boolean {
  const t = text.trimStart()
  return t.startsWith('# Oppgaveverksted') || t.startsWith('Dette er del ') || /Du har fått kildematerialet i de \d+ forrige meldingene/.test(t)
}

/** The template in the prompt uses "…" as placeholder values; a real reply does not */
export function looksLikeTemplate(json: unknown): boolean {
  const s = JSON.stringify(json)
  const placeholders = (s.match(/"…"|"Tema - Underemne"|"Tema i emnet"|"Kort, beskrivende tittel"/g) ?? []).length
  return placeholders >= 2
}

export function parseReply(text: string): ParsedReply {
  if (isOwnPrompt(text))
    throw new Error('Det på utklippstavlen er meldingen til Copilot, ikke svaret. Klikk kopier-knappen under svaret i Copilot først.')
  const json = extractJson(text)
  if (looksLikeTemplate(json))
    throw new Error('Dette er malen fra meldingen, ikke et svar fra Copilot. Klikk kopier-knappen under svaret i Copilot først.')
  return { kind: replyKind(json), json }
}

/** Cheap check for the clipboard watcher: does this text look like one of our replies? */
export function looksLikeReply(text: string): boolean {
  return text.length > 20 && text.includes(MARKER_KEY) && text.includes('{')
}
