// Program settings (stored per Windows user in %APPDATA%, never in a project).

export type CopilotTarget = 'app' | 'web' | 'custom'

export interface Settings {
  /** How "Åpne Copilot" opens Copilot */
  copilotTarget: CopilotTarget
  /** URI or https address when copilotTarget is 'custom' */
  copilotCustom: string
  /** Max characters in one message pasted into Copilot */
  maxMessageChars: number
  /** Max characters of source text (emne + pensum) in total per prompt */
  maxSourceChars: number
  /** How many tasks Copilot is asked for in one round */
  perRound: number
  /** Tasks per quality-check message (Copilot fails on very long answers) */
  reviewBatch: number
  /** Send pensum along with the quality check */
  sourcesInReview: boolean
  /** Let the program drive the Copilot app itself (Windows) */
  autoCopilot: boolean
  /**
   * Most files Copilot takes in one message. Copilot said "up to 5 files at a
   * time" for a personal account (27.11.2026); some accounts take 3. The
   * program lowers this by itself when Copilot refuses files.
   */
  filesPerMessage: number
  /** Choose Think deeper in Copilot before sending */
  thinkDeeper: boolean
  /** Watch the clipboard for Copilot's reply while a prompt is open */
  watchClipboard: boolean
  /** WISEflow user id for metadata.created_by in exports (optional) */
  wiseflowUserId: number | null
  /** Put the answer key in the item note too (author-only field) */
  answerKeyInNote: boolean
  /** USN setup: colours and type close to USN's visual profile, and the USN course picker */
  usn: boolean
}

export const defaultSettings = (): Settings => ({
  copilotTarget: 'app',
  copilotCustom: '',
  // The Copilot app on Windows accepted a 46 000-character message (tested 27.11.2026)
  maxMessageChars: 40000,
  maxSourceChars: 60000,
  perRound: 10,
  reviewBatch: 5,
  sourcesInReview: true,
  autoCopilot: true,
  filesPerMessage: 5,
  thinkDeeper: true,
  watchClipboard: true,
  wiseflowUserId: null,
  answerKeyInNote: true,
  usn: false
})

/** What each target opens. Opening a URI never needs administrator rights. */
export const COPILOT_URIS: Record<Exclude<CopilotTarget, 'custom'>, string> = {
  app: 'ms-copilot:',
  web: 'https://m365.cloud.microsoft/chat'
}

export const COPILOT_TARGET_LABELS: Record<CopilotTarget, string> = {
  app: 'Copilot-appen i Windows',
  web: 'Microsoft 365 Copilot Chat i nettleseren',
  custom: 'Egen adresse'
}

export function copilotUri(s: Settings): string {
  return s.copilotTarget === 'custom' ? s.copilotCustom.trim() : COPILOT_URIS[s.copilotTarget]
}

export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Partial<Settings>
  return {
    ...d,
    ...r,
    maxMessageChars: clampInt(r.maxMessageChars, 2000, 200000, d.maxMessageChars),
    maxSourceChars: clampInt(r.maxSourceChars, 0, 2000000, d.maxSourceChars),
    perRound: clampInt(r.perRound, 1, 50, d.perRound),
    reviewBatch: clampInt(r.reviewBatch, 1, 50, d.reviewBatch),
    filesPerMessage: clampInt(r.filesPerMessage, 1, 20, d.filesPerMessage)
  }
}

function clampInt(v: unknown, min: number, max: number, d: number): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d
}
