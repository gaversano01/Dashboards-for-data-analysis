import DatabaseSql from 'better-sqlite3'
import fs from 'node:fs'
import Papa from 'papaparse'
import dayjs from 'dayjs'

export type CampaignRow = {
  date: string
  channel: string
  campaign: string
  impressions: number
  clicks: number
  spend: number
  leads: number
  opportunities: number
  revenue: number
}

export type NormalizedEventRow = CampaignRow & {
  provider?: string
  sourceId?: string
}

export class Database {
  private db: DatabaseSql.Database

  constructor(private dbPath: string) {
    this.db = new DatabaseSql(dbPath)
  }

  init(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY,
        date TEXT NOT NULL,
        channel TEXT NOT NULL,
        campaign TEXT NOT NULL,
        impressions INTEGER DEFAULT 0,
        clicks INTEGER DEFAULT 0,
        spend REAL DEFAULT 0,
        leads INTEGER DEFAULT 0,
        opportunities INTEGER DEFAULT 0,
        revenue REAL DEFAULT 0,
        provider TEXT,
        source_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_date ON events(date);
      CREATE INDEX IF NOT EXISTS idx_events_channel ON events(channel);
      CREATE INDEX IF NOT EXISTS idx_events_provider ON events(provider);
      CREATE TABLE IF NOT EXISTS sources (
        id INTEGER PRIMARY KEY,
        type TEXT NOT NULL,
        file_path TEXT,
        mapping_json TEXT
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        provider TEXT PRIMARY KEY,
        access_token TEXT,
        refresh_token TEXT,
        expiry_epoch INTEGER
      );
      CREATE TABLE IF NOT EXISTS connector_configs (
        provider TEXT PRIMARY KEY,
        client_id TEXT,
        client_secret TEXT,
        redirect_uri TEXT,
        scopes TEXT
      );
      CREATE TABLE IF NOT EXISTS views (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        route TEXT NOT NULL,
        state_json TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `)
  }

  importCsv(filePath: string, mapping: Record<string, string>) {
    const csv = fs.readFileSync(filePath, 'utf-8')
    const parsed = Papa.parse(csv, { header: true, dynamicTyping: true })
    const rows = (parsed.data as any[]).filter(Boolean)

    const insert = this.db.prepare(`
      INSERT INTO events (
        date, channel, campaign, impressions, clicks, spend, leads, opportunities, revenue, provider, source_id
      ) VALUES (@date, @channel, @campaign, @impressions, @clicks, @spend, @leads, @opportunities, @revenue, @provider, @sourceId)
    `)
    const tx = this.db.transaction((records: CampaignRow[]) => {
      for (const rec of records) insert.run({ ...rec, provider: 'csv', sourceId: filePath })
    })

    const normalized: CampaignRow[] = rows.map((r) => ({
      date: String(r[mapping.date] ?? r.date ?? ''),
      channel: String(r[mapping.channel] ?? r.channel ?? ''),
      campaign: String(r[mapping.campaign] ?? r.campaign ?? ''),
      impressions: Number(r[mapping.impressions] ?? r.impressions ?? 0) || 0,
      clicks: Number(r[mapping.clicks] ?? r.clicks ?? 0) || 0,
      spend: Number(r[mapping.spend] ?? r.spend ?? 0) || 0,
      leads: Number(r[mapping.leads] ?? r.leads ?? 0) || 0,
      opportunities: Number(r[mapping.opportunities] ?? r.opportunities ?? 0) || 0,
      revenue: Number(r[mapping.revenue] ?? r.revenue ?? 0) || 0,
    }))

    tx(normalized)
    return { inserted: normalized.length }
  }

  insertEventsNormalized(records: NormalizedEventRow[]) {
    const insert = this.db.prepare(`
      INSERT INTO events (
        date, channel, campaign, impressions, clicks, spend, leads, opportunities, revenue, provider, source_id
      ) VALUES (@date, @channel, @campaign, @impressions, @clicks, @spend, @leads, @opportunities, @revenue, @provider, @sourceId)
    `)
    const tx = this.db.transaction((rows: NormalizedEventRow[]) => {
      for (const r of rows) insert.run(r)
    })
    tx(records)
    return { inserted: records.length }
  }

  getSummaryMetrics(from: string, to: string) {
    const stmt = this.db.prepare(`
      SELECT 
        SUM(impressions) as impressions,
        SUM(clicks) as clicks,
        SUM(spend) as spend,
        SUM(leads) as leads,
        SUM(opportunities) as opportunities,
        SUM(revenue) as revenue
      FROM events WHERE date BETWEEN ? AND ?
    `)
    return stmt.get(from, to)
  }

  getChannelComparisons(from: string, to: string) {
    const stmt = this.db.prepare(`
      SELECT channel,
        SUM(spend) as spend,
        SUM(clicks) as clicks,
        SUM(leads) as leads,
        SUM(opportunities) as opportunities,
        SUM(revenue) as revenue
      FROM events WHERE date BETWEEN ? AND ?
      GROUP BY channel
      ORDER BY revenue DESC
    `)
    return stmt.all(from, to)
  }

  getFunnel(from: string, to: string) {
    const stmt = this.db.prepare(`
      SELECT 
        SUM(impressions) as impressions,
        SUM(clicks) as clicks,
        SUM(leads) as leads,
        SUM(opportunities) as opportunities,
        SUM(revenue) as revenue
      FROM events WHERE date BETWEEN ? AND ?
    `)
    const row = stmt.get(from, to) as any
    return [
      { stage: 'Impressions', value: row.impressions || 0 },
      { stage: 'Clicks', value: row.clicks || 0 },
      { stage: 'Leads', value: row.leads || 0 },
      { stage: 'Opportunities', value: row.opportunities || 0 },
      { stage: 'Revenue', value: row.revenue || 0 },
    ]
  }

  getBudgetAdvice(
    from: string,
    to: string,
    budget: number,
    options?: {
      model?: 'roi' | 'cpl' | 'cac'
      targetCpl?: number
      targetCac?: number
      minFloors?: Record<string, number>
      maxCaps?: Record<string, number>
      attribution?: 'last_touch' | 'first_touch' | 'linear' | 'time_decay'
    }
  ) {
    const channels = this.getChannelComparisons(from, to) as any[]

    // Basic per-channel stats
    const stats = channels.map((c) => ({
      channel: c.channel as string,
      spend: Number(c.spend || 0),
      revenue: Number(c.revenue || 0),
      leads: Number(c.leads || 0),
      opportunities: Number(c.opportunities || 0),
    }))

    // Select scoring model
    const model = options?.model || 'roi'
    const targetCpl = options?.targetCpl
    const targetCac = options?.targetCac
    const minFloors = options?.minFloors || {}
    const maxCaps = options?.maxCaps || {}

    const scores = stats.map((s) => {
      let score = 0
      if (model === 'roi') {
        score = s.spend > 0 ? s.revenue / s.spend : 0
      } else if (model === 'cpl') {
        const cpl = s.leads > 0 ? s.spend / s.leads : Infinity
        score = targetCpl ? (targetCpl / cpl) : (1 / cpl)
      } else if (model === 'cac') {
        const conversions = s.opportunities // proxy for acquisitions
        const cac = conversions > 0 ? s.spend / conversions : Infinity
        score = targetCac ? (targetCac / cac) : (1 / cac)
      }
      // Clamp negatives
      if (!Number.isFinite(score) || score < 0) score = 0
      return { channel: s.channel, score }
    })

    // Start with floors
    const allocationsInit: Record<string, number> = {}
    let remaining = budget
    for (const ch of stats.map((s) => s.channel)) {
      const floor = Number(minFloors[ch] || 0)
      allocationsInit[ch] = floor
      remaining -= floor
    }
    if (remaining < 0) remaining = 0

    // Greedy allocation by score with caps
    const byScore = [...scores].sort((a, b) => b.score - a.score)
    const caps: Record<string, number> = {}
    for (const ch of stats.map((s) => s.channel)) caps[ch] = Number(maxCaps[ch] || Infinity)

    const allocations: Record<string, number> = { ...allocationsInit }
    for (const s of byScore) {
      if (remaining <= 0) break
      const cap = caps[s.channel]
      const current = allocations[s.channel] || 0
      const room = Math.max(0, cap - current)
      if (room <= 0) continue
      const add = Math.min(remaining, room)
      allocations[s.channel] = current + add
      remaining -= add
    }

    const result = Object.entries(allocations).map(([channel, amount]) => ({ channel, amount }))
    return { budget, allocations: result }
  }

  addCsvSource(filePath: string, mapping: Record<string, string>) {
    const stmt = this.db.prepare(`INSERT INTO sources (type, file_path, mapping_json) VALUES ('csv', ?, ?)`)
    const res = stmt.run(filePath, JSON.stringify(mapping))
    return { id: Number(res.lastInsertRowid) }
  }

  listSources() {
    const stmt = this.db.prepare(`SELECT id, type, file_path as filePath, mapping_json as mappingJson FROM sources`)
    const rows = stmt.all()
    return rows.map((r: any) => ({ id: r.id, type: r.type, filePath: r.filePath, mapping: JSON.parse(r.mappingJson || '{}') }))
  }

  runAllSources() {
    const sources = this.listSources()
    let totalImported = 0
    for (const s of sources) {
      if (s.type === 'csv' && s.filePath) {
        const res = this.importCsv(s.filePath, s.mapping)
        totalImported += res.inserted
      }
    }
    return { totalImported }
  }

  // Settings helpers for connector last sync timestamps
  getConnectorLastSync(provider: string): string | null {
    return this.getSetting(`lastSync:${provider}`)
  }

  setConnectorLastSync(provider: string, isoDate: string) {
    this.setSetting(`lastSync:${provider}`, isoDate)
  }

  // Optional: load randomized sample data for quick demos
  loadSampleData(days: number = 60) {
    const channels = ['google_ads', 'meta', 'tiktok', 'adroll', 'linkedin', 'email', 'organic', 'direct']
    const today = dayjs().startOf('day')
    const start = today.subtract(days - 1, 'day')

    const records: NormalizedEventRow[] = []
    for (let i = 0; i < days; i++) {
      const date = start.add(i, 'day').format('YYYY-MM-DD')
      for (const ch of channels) {
        const base = this.hashString(ch) % 100
        const season = 1 + 0.2 * Math.sin(i / 7)
        const spend = Math.max(0, Math.round((50 + base) * season + Math.random() * 40))
        const clicks = Math.round(spend * (0.8 + Math.random() * 0.6))
        const impressions = clicks * (10 + (this.hashString(date + ch) % 5))
        const leads = Math.round(clicks * (0.05 + Math.random() * 0.02))
        const opportunities = Math.round(leads * (0.2 + Math.random() * 0.2))
        const revenue = Math.round(spend * (1.2 + (base % 30) / 20 + Math.random()))
        records.push({
          date,
          channel: ch,
          campaign: `${ch}-campaign-${(i % 5) + 1}`,
          impressions,
          clicks,
          spend,
          leads,
          opportunities,
          revenue,
          provider: 'sample',
          sourceId: 'sample-loader',
        })
      }
    }
    const res = this.insertEventsNormalized(records)
    return res
  }

  private hashString(input: string): number {
    let hash = 0
    for (let i = 0; i < input.length; i++) {
      hash = (hash << 5) - hash + input.charCodeAt(i)
      hash |= 0
    }
    return Math.abs(hash)
  }

  getSetting(key: string): string | null {
    const stmt = this.db.prepare(`SELECT value FROM settings WHERE key = ?`)
    const row = stmt.get(key) as any
    return row?.value ?? null
  }

  setSetting(key: string, value: string) {
    const stmt = this.db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    stmt.run(key, value)
  }

  saveConnectorConfig(provider: string, cfg: { clientId: string; clientSecret: string; redirectUri: string; scopes: string[] }) {
    const stmt = this.db.prepare(`INSERT INTO connector_configs (provider, client_id, client_secret, redirect_uri, scopes)
      VALUES (@provider, @clientId, @clientSecret, @redirectUri, @scopes)
      ON CONFLICT(provider) DO UPDATE SET client_id=excluded.client_id, client_secret=excluded.client_secret, redirect_uri=excluded.redirect_uri, scopes=excluded.scopes`)
    stmt.run({ provider, ...cfg, scopes: cfg.scopes.join(' ') })
    return { ok: true }
  }

  getConnectorConfig(provider: string) {
    const row = this.db.prepare(`SELECT provider, client_id as clientId, client_secret as clientSecret, redirect_uri as redirectUri, scopes FROM connector_configs WHERE provider = ?`).get(provider) as any
    if (!row) return null
    return { ...row, scopes: String(row.scopes || '').split(' ').filter(Boolean) }
  }

  saveOAuthToken(provider: string, token: { accessToken: string; refreshToken?: string; expiryEpoch?: number }) {
    const stmt = this.db.prepare(`INSERT INTO oauth_tokens (provider, access_token, refresh_token, expiry_epoch)
      VALUES (@provider, @accessToken, @refreshToken, @expiryEpoch)
      ON CONFLICT(provider) DO UPDATE SET access_token=excluded.access_token, refresh_token=excluded.refresh_token, expiry_epoch=excluded.expiry_epoch`)
    stmt.run({ provider, ...token })
    return { ok: true }
  }

  getOAuthToken(provider: string) {
    return this.db.prepare(`SELECT provider, access_token as accessToken, refresh_token as refreshToken, expiry_epoch as expiryEpoch FROM oauth_tokens WHERE provider = ?`).get(provider)
  }

  createView(name: string, route: string, state: unknown) {
    const stmt = this.db.prepare(`INSERT INTO views (name, route, state_json) VALUES (?, ?, ?)`)
    const res = stmt.run(name, route, JSON.stringify(state))
    return { id: Number(res.lastInsertRowid) }
  }

  listViews(route?: string) {
    if (route) {
      return this.db.prepare(`SELECT id, name, route, state_json as stateJson, created_at as createdAt FROM views WHERE route = ? ORDER BY created_at DESC`).all(route)
    }
    return this.db.prepare(`SELECT id, name, route, state_json as stateJson, created_at as createdAt FROM views ORDER BY created_at DESC`).all()
  }

  deleteView(id: number) {
    this.db.prepare(`DELETE FROM views WHERE id = ?`).run(id)
    return { ok: true }
  }
}
