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
        revenue REAL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_events_date ON events(date);
      CREATE INDEX IF NOT EXISTS idx_events_channel ON events(channel);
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
    `)
  }

  importCsv(filePath: string, mapping: Record<string, string>) {
    const csv = fs.readFileSync(filePath, 'utf-8')
    const parsed = Papa.parse(csv, { header: true, dynamicTyping: true })
    const rows = (parsed.data as any[]).filter(Boolean)

    const insert = this.db.prepare(`
      INSERT INTO events (
        date, channel, campaign, impressions, clicks, spend, leads, opportunities, revenue
      ) VALUES (@date, @channel, @campaign, @impressions, @clicks, @spend, @leads, @opportunities, @revenue)
    `)
    const tx = this.db.transaction((records: CampaignRow[]) => {
      for (const rec of records) insert.run(rec)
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

  getBudgetAdvice(from: string, to: string, budget: number) {
    const channels = this.getChannelComparisons(from, to) as any[]
    // Simple ROI-based allocation: proportional to revenue/spend (with floor)
    const roiScores = channels.map((c) => ({
      channel: c.channel,
      score: c.spend > 0 ? c.revenue / c.spend : 0,
    }))
    const totalScore = roiScores.reduce((a, b) => a + b.score, 0)
    const allocations = roiScores.map((r) => ({
      channel: r.channel,
      amount: totalScore > 0 ? (r.score / totalScore) * budget : budget / (roiScores.length || 1),
    }))
    return { budget, allocations }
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
}
