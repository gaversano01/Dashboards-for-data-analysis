import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  importCsv: (filePath: string, mapping: Record<string, string>) =>
    ipcRenderer.invoke('db:importCsv', { filePath, mapping }),
  addCsvSource: (filePath: string, mapping: Record<string, string>) =>
    ipcRenderer.invoke('db:addCsvSource', { filePath, mapping }),
  listSources: () => ipcRenderer.invoke('db:listSources'),
  runAllSources: () => ipcRenderer.invoke('db:runAllSources'),
  connectors: {
    saveConfig: (provider: string, config: { clientId: string; clientSecret: string; redirectUri: string; scopes: string[] }) =>
      ipcRenderer.invoke('connector:saveConfig', { provider, config }),
    getConfig: (provider: string) => ipcRenderer.invoke('connector:getConfig', provider),
    saveToken: (provider: string, token: { accessToken: string; refreshToken?: string; expiryEpoch?: number }) =>
      ipcRenderer.invoke('connector:saveToken', { provider, token }),
    getToken: (provider: string) => ipcRenderer.invoke('connector:getToken', provider),
  },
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
  views: {
    create: (name: string, route: string, state: unknown) => ipcRenderer.invoke('views:create', { name, route, state }),
    list: (route?: string) => ipcRenderer.invoke('views:list', route),
    delete: (id: number) => ipcRenderer.invoke('views:delete', id),
  },
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),
})
