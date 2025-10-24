import { app, BrowserWindow, ipcMain, shell } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Database } from './persistence/database'
import { ingestProvider, listConnectorStatuses, runAllConnectors } from './connectors/ingestion'

const __dirnameResolved = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let database: Database | null = null
let refreshTimer: NodeJS.Timeout | null = null

async function createMainWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    webPreferences: {
      preload: path.join(__dirnameResolved, '../preload/preload.cjs'),
      sandbox: false,
    },
    show: false,
  })

  win.once('ready-to-show', () => win.show())

  if (!app.isPackaged) {
    await win.loadURL('http://localhost:5173')
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    await win.loadFile(path.join(__dirnameResolved, '../../dist/index.html'))
  }

  return win
}

function registerIpcHandlers(db: Database) {
  ipcMain.handle('db:importCsv', async (_e, payload: { filePath: string; mapping: Record<string, string> }) => {
    return db.importCsv(payload.filePath, payload.mapping)
  })
  ipcMain.handle('db:addCsvSource', async (_e, payload: { filePath: string; mapping: Record<string, string> }) => {
    return db.addCsvSource(payload.filePath, payload.mapping)
  })
  ipcMain.handle('db:listSources', async () => db.listSources())
  ipcMain.handle('db:runAllSources', async () => db.runAllSources())

  // Connectors: configs and tokens
  ipcMain.handle('connector:saveConfig', async (_e, payload: { provider: string; config: { clientId: string; clientSecret: string; redirectUri: string; scopes: string[] } }) => {
    return db.saveConnectorConfig(payload.provider, payload.config)
  })
  ipcMain.handle('connector:getConfig', async (_e, provider: string) => db.getConnectorConfig(provider))
  ipcMain.handle('connector:saveToken', async (_e, payload: { provider: string; token: { accessToken: string; refreshToken?: string; expiryEpoch?: number } }) => db.saveOAuthToken(payload.provider, payload.token))
  ipcMain.handle('connector:getToken', async (_e, provider: string) => db.getOAuthToken(provider))

  ipcMain.handle('metrics:getSummary', async (_e, payload: { range: { from: string; to: string } }) => {
    return db.getSummaryMetrics(payload.range.from, payload.range.to)
  })

  ipcMain.handle('metrics:compareChannels', async (_e, payload: { range: { from: string; to: string } }) => {
    return db.getChannelComparisons(payload.range.from, payload.range.to)
  })

  ipcMain.handle('metrics:funnel', async (_e, payload: { range: { from: string; to: string } }) => {
    return db.getFunnel(payload.range.from, payload.range.to)
  })

  ipcMain.handle('budget:advice', async (_e, payload: { range: { from: string; to: string }; budget: number; options?: any }) => {
    return db.getBudgetAdvice(payload.range.from, payload.range.to, payload.budget, payload.options)
  })

  // Connectors ingestion & status
  ipcMain.handle('connector:ingestOne', async (_e, payload: { provider: string; since?: string; until?: string }) => {
    return ingestProvider(db, payload.provider as any, payload.since, payload.until)
  })
  ipcMain.handle('connector:ingestAll', async () => runAllConnectors(db))
  ipcMain.handle('connector:statusOne', async (_e, provider: string) => listConnectorStatuses(db).find((s) => s.provider === (provider as any)) ?? { provider, lastSync: null })
  ipcMain.handle('connector:statusAll', async () => listConnectorStatuses(db))

  // Views persistence
  ipcMain.handle('views:create', async (_e, payload: { name: string; route: string; state: unknown }) => db.createView(payload.name, payload.route, payload.state))
  ipcMain.handle('views:list', async (_e, route?: string) => db.listViews(route))
  ipcMain.handle('views:delete', async (_e, id: number) => db.deleteView(id))

  ipcMain.handle('app:openExternal', async (_e, url: string) => {
    await shell.openExternal(url)
    return true
  })

  // Sample data loader
  ipcMain.handle('db:loadSampleData', async (_e, payload?: { days?: number }) => {
    const days = Number(payload?.days || 60)
    return db.loadSampleData(days)
  })

  ipcMain.handle('scheduler:set', async (_e, payload: { minutes: number }) => {
    if (refreshTimer) {
      clearInterval(refreshTimer)
      refreshTimer = null
    }
    if (payload.minutes > 0) {
      database.setSetting('refreshMinutes', String(payload.minutes))
      refreshTimer = setInterval(() => {
        try {
          database?.runAllSources()
          // Also run provider connectors
          if (database) void runAllConnectors(database)
        } catch (err) {
          // ignore periodic errors
        }
      }, payload.minutes * 60 * 1000)
    } else {
      database.setSetting('refreshMinutes', '0')
    }
    return { ok: true }
  })

  ipcMain.handle('scheduler:get', async () => {
    const val = database.getSetting('refreshMinutes')
    return { minutes: Number(val || 0) }
  })
}

app.whenReady().then(async () => {
  database = new Database(path.join(app.getPath('userData'), 'marketing.db'))
  database.init()

  mainWindow = await createMainWindow()
  registerIpcHandlers(database)
  // Boot existing scheduler
  const minutes = Number(database.getSetting('refreshMinutes') || 0)
  if (minutes > 0) {
    refreshTimer = setInterval(() => {
      try {
        database?.runAllSources()
        if (database) void runAllConnectors(database)
      } catch {}
    }, minutes * 60 * 1000)
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
