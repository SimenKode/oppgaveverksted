// The bridge between the window (renderer) and the main process.
import type { Settings } from './settings'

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

export interface Api {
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
