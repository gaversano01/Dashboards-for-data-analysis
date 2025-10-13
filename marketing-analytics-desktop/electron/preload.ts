import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  importCsv: (filePath: string, mapping: Record<string, string>) =>
    ipcRenderer.invoke('db:importCsv', { filePath, mapping }),
  addCsvSource: (filePath: string, mapping: Record<string, string>) =>
    ipcRenderer.invoke('db:addCsvSource', { filePath, mapping }),
  listSources: () => ipcRenderer.invoke('db:listSources'),
  runAllSources: () => ipcRenderer.invoke('db:runAllSources'),
  scheduler: {
    get: () => ipcRenderer.invoke('scheduler:get'),
    set: (minutes: number) => ipcRenderer.invoke('scheduler:set', { minutes }),
  },
  getSummary: (range: { from: string; to: string }) =>
    ipcRenderer.invoke('metrics:getSummary', { range }),
  compareChannels: (range: { from: string; to: string }) =>
    ipcRenderer.invoke('metrics:compareChannels', { range }),
  funnel: (range: { from: string; to: string }) =>
    ipcRenderer.invoke('metrics:funnel', { range }),
  budgetAdvice: (range: { from: string; to: string }, budget: number) =>
    ipcRenderer.invoke('budget:advice', { range, budget }),
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),
})
