// The bridge between the window (renderer) and the main process.
import type { Settings } from './settings'
import type { UsnCourse, UsnSemester } from './usn'

export interface OpenedFile {
  path: string
  name: string
  content: string
}

export interface FetchedPage {
  title: string
  text: string
  url: string
  /** Local copy, when the link was a document (PDF, Word, PowerPoint) */
  file?: string
}

export interface PickedImage {
  dataUrl: string
  name: string
}

export interface CopilotMessage {
  text: string
  /** Absolute paths of files to attach right before this message */
  attachments: string[]
}

export interface CopilotJob {
  messages: CopilotMessage[]
  /** Most files Copilot takes in one message; the rest go in short messages before */
  filesPerMessage: number
  /** Text of those short messages that only carry files */
  filesOnlyText: string
  newChat: boolean
  thinkDeeper: boolean
  timeoutSec?: number
}

export type CopilotEvent =
  | { event: 'step'; id: 'start' | 'newchat' | 'model' | 'attach' | 'send' | 'wait' | 'read'; text: string }
  | { event: 'warning'; text: string }
  | { event: 'tick'; seconds: number }
  /** Copilot refused files; this is the most it takes per message */
  | { event: 'filelimit'; value: number }

export type CopilotRunResult = { ok: true; text: string } | { ok: false; code: string; error: string }

export interface Api {
  /** Can the program drive the Copilot app itself (Windows only)? */
  copilotAutoAvailable(): Promise<boolean>
  runCopilot(job: CopilotJob): Promise<CopilotRunResult>
  cancelCopilot(): Promise<void>
  /** Progress from a running job. Returns a function that stops listening. */
  onCopilotEvent(cb: (e: CopilotEvent) => void): () => void
  getSettings(): Promise<Settings>
  setSettings(s: Settings): Promise<void>
  /** Open a project (.oppgaver.json) or a WISEflow export (.json) */
  openProject(): Promise<OpenedFile | null>
  /** Save; asks for a location when path is null. Returns the path, or null if cancelled. */
  saveProject(path: string | null, content: string, suggestedName: string): Promise<string | null>
  readAutosave(): Promise<string | null>
  writeAutosave(content: string): Promise<void>
  /** Save an export. Returns the path, or null if cancelled. */
  saveFile(suggestedName: string, filterName: string, extensions: string[], data: Uint8Array | string): Promise<string | null>
  pickSourceFiles(): Promise<string[]>
  readSourceFile(path: string): Promise<string>
  fetchUrl(url: string): Promise<FetchedPage>
  /** Search USN's course plans for one term (code or name) */
  searchUsnCourses(query: string, year: number, semester: UsnSemester): Promise<UsnCourse[]>
  /** The newest course plan id for a code and version, or null */
  newestUsnPlan(id: string): Promise<string | null>
  pickImage(): Promise<PickedImage | null>
  readClipboard(): Promise<string>
  writeClipboard(text: string): Promise<void>
  openCopilot(uri: string): Promise<void>
  showInFolder(path: string): Promise<void>
  openExternal(url: string): Promise<void>
  appInfo(): Promise<{ version: string; platform: string; userData: string }>
}

declare global {
  interface Window {
    api: Api
  }
}
