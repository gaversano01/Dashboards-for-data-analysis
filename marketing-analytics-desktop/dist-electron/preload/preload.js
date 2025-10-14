import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("api", {
  importCsv: (filePath, mapping) => ipcRenderer.invoke("db:importCsv", { filePath, mapping }),
  addCsvSource: (filePath, mapping) => ipcRenderer.invoke("db:addCsvSource", { filePath, mapping }),
  listSources: () => ipcRenderer.invoke("db:listSources"),
  runAllSources: () => ipcRenderer.invoke("db:runAllSources"),
  getSummary: (range) => ipcRenderer.invoke("metrics:getSummary", { range }),
  compareChannels: (range) => ipcRenderer.invoke("metrics:compareChannels", { range }),
  funnel: (range) => ipcRenderer.invoke("metrics:funnel", { range }),
  budgetAdvice: (range, budget) => ipcRenderer.invoke("budget:advice", { range, budget }),
  openExternal: (url) => ipcRenderer.invoke("app:openExternal", url)
});
