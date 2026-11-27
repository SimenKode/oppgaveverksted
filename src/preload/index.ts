import { contextBridge, ipcRenderer } from 'electron'
import type { Api, CopilotEvent } from '../shared/api'

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api: Api = {
  copilotAutoAvailable: call('copilot:autoAvailable') as Api['copilotAutoAvailable'],
  runCopilot: call('copilot:run') as Api['runCopilot'],
  cancelCopilot: call('copilot:cancel') as Api['cancelCopilot'],
  onCopilotEvent: (cb) => {
    const h = (_e: unknown, ev: CopilotEvent) => cb(ev)
    ipcRenderer.on('copilot:event', h)
    return () => ipcRenderer.removeListener('copilot:event', h)
  },
  getSettings: call('settings:get') as Api['getSettings'],
  setSettings: call('settings:set') as Api['setSettings'],
  openProject: call('project:open') as Api['openProject'],
  saveProject: call('project:save') as Api['saveProject'],
  readAutosave: call('autosave:read') as Api['readAutosave'],
  writeAutosave: call('autosave:write') as Api['writeAutosave'],
  saveFile: call('file:save') as Api['saveFile'],
  pickSourceFiles: call('sources:pick') as Api['pickSourceFiles'],
  readSourceFile: call('sources:read') as Api['readSourceFile'],
  fetchUrl: call('sources:fetch') as Api['fetchUrl'],
  pickImage: call('image:pick') as Api['pickImage'],
  readClipboard: call('clipboard:read') as Api['readClipboard'],
  writeClipboard: call('clipboard:write') as Api['writeClipboard'],
  openCopilot: call('copilot:open') as Api['openCopilot'],
  searchUsnCourses: call('usn:search') as Api['searchUsnCourses'],
  newestUsnPlan: call('usn:newest') as Api['newestUsnPlan'],
  showInFolder: call('shell:show') as Api['showInFolder'],
  openExternal: call('shell:external') as Api['openExternal'],
  appInfo: call('app:info') as Api['appInfo']
}

contextBridge.exposeInMainWorld('api', api)
