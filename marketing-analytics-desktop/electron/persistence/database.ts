import DatabaseSql from 'better-sqlite3'
import fs from 'node:fs'
import Papa from 'papaparse'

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

  /**
   * Flexible aggregation over the unified `events` table.
   * Supports optional grouping, filters, ordering and limiting.
   */
  queryMetrics(params: {
    from: string
    to: string
    groupBy?: 'channel' | 'campaign' | 'date' | 'provider'
    metrics: Array<'impressions' | 'clicks' | 'spend' | 'leads' | 'opportunities' | 'revenue'>
    filters?: { channel?: string[]; campaign?: string[]; provider?: string[] }
    orderBy?: { field: 'group' | 'impressions' | 'clicks' | 'spend' | 'leads' | 'opportunities' | 'revenue'; dir: 'asc' | 'desc' }
    limit?: number
  }) {
    const { from, to } = params
    const allowedGroupBy = new Set(['channel', 'campaign', 'date', 'provider'] as const)
    const hasGroup = !!params.groupBy && allowedGroupBy.has(params.groupBy)

    const allowedMetrics = new Set(['impressions', 'clicks', 'spend', 'leads', 'opportunities', 'revenue'] as const)
    const selectedMetrics = (params.metrics && params.metrics.length > 0)
      ? params.metrics.filter((m) => allowedMetrics.has(m))
      : ['impressions', 'clicks', 'spend', 'leads', 'opportunities', 'revenue']

    // Build SELECT clause
    const selectCols: string[] = []
    if (hasGroup) selectCols.push(`${params.groupBy} as groupValue`)
    for (const m of selectedMetrics) selectCols.push(`SUM(${m}) as ${m}`)

    // Build WHERE clause
    const where: string[] = ['date BETWEEN ? AND ?']
    const values: any[] = [from, to]

    const addInFilter = (col: 'channel' | 'campaign' | 'provider', list?: string[]) => {
      if (list && list.length > 0) {
        const placeholders = list.map(() => '?').join(',')
        where.push(`${col} IN (${placeholders})`)
        values.push(...list)
      }
    }
    addInFilter('channel', params.filters?.channel)
    addInFilter('campaign', params.filters?.campaign)
    addInFilter('provider', params.filters?.provider)

    // Base SQL
    let sql = `SELECT ${selectCols.join(', ')} FROM events WHERE ${where.join(' AND ')}`
    if (hasGroup) sql += ` GROUP BY ${params.groupBy}`

    if (params.orderBy) {
      const allowedOrderFields = new Set(['group', 'impressions', 'clicks', 'spend', 'leads', 'opportunities', 'revenue'] as const)
      const field = params.orderBy.field
      if (allowedOrderFields.has(field)) {
        const fieldSql = field === 'group' ? (hasGroup ? 'groupValue' : null) : field
        if (fieldSql) sql += ` ORDER BY ${fieldSql} ${params.orderBy.dir?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC'}`
      }
    }

    if (params.limit && Number.isFinite(params.limit) && params.limit! > 0) {
      sql += ` LIMIT ${Math.floor(params.limit!)}
      `
    }

    const stmt = this.db.prepare(sql)
    const rows = stmt.all(...values) as any[]
    if (hasGroup) {
      return rows.map((r) => ({ group: String(r.groupValue), ...Object.fromEntries(selectedMetrics.map((m) => [m, Number(r[m] || 0)])) }))
    }
    // Ungrouped single row aggregate
    const row = rows[0] || {}
    return [{ ...Object.fromEntries(selectedMetrics.map((m) => [m, Number(row[m] || 0)])) }]
  }

  /** Return distinct values for a column to power filters */
  distinctValues(params: { field: 'channel' | 'campaign' | 'provider'; from?: string; to?: string; q?: string; limit?: number }) {
    const { field, from, to, q } = params
    const allowed = new Set(['channel', 'campaign', 'provider'] as const)
    if (!allowed.has(field)) return []
    const where: string[] = []
    const values: any[] = []
    if (from && to) {
      where.push('date BETWEEN ? AND ?')
      values.push(from, to)
    }
    if (q) {
      where.push(`${field} LIKE ?`)
      values.push(`%${q}%`)
    }
    let sql = `SELECT DISTINCT ${field} as value FROM events`
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`
    sql += ' ORDER BY value'
    if (params.limit && Number.isFinite(params.limit) && params.limit! > 0) {
      sql += ` LIMIT ${Math.floor(params.limit!)}
      `
    }
    const stmt = this.db.prepare(sql)
    const rows = stmt.all(...values) as any[]
    return rows.map((r) => String(r.value)).filter(Boolean)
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
