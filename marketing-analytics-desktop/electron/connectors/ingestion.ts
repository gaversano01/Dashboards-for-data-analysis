import dayjs from 'dayjs'
import { Database } from '../persistence/database'

export type Provider = 'google_ads' | 'ga4' | 'meta' | 'linkedin' | 'tiktok' | 'adroll'

export type IngestResult = {
  provider: Provider
  inserted: number
  startedAt: string
  finishedAt: string
  ok: boolean
  message?: string
}

const KNOWN_PROVIDERS: Provider[] = ['google_ads', 'ga4', 'meta', 'linkedin', 'tiktok', 'adroll']

export async function ingestProvider(db: Database, provider: Provider, sinceIso?: string, untilIso?: string): Promise<IngestResult> {
  const startedAt = new Date().toISOString()
  try {
    const cfg = db.getConnectorConfig(provider)
    const tok = db.getOAuthToken(provider as string)
    if (!cfg) {
      return { provider, inserted: 0, startedAt, finishedAt: new Date().toISOString(), ok: false, message: 'Missing connector config' }
    }
    if (!tok || !tok.accessToken) {
      return { provider, inserted: 0, startedAt, finishedAt: new Date().toISOString(), ok: false, message: 'Missing OAuth token' }
    }

    // Placeholder: real API ingestion per provider to be implemented.
    const from = sinceIso || dayjs().subtract(1, 'day').format('YYYY-MM-DD')
    const to = untilIso || dayjs().format('YYYY-MM-DD')
    void from; void to

    // TODO: implement provider-specific fetchers and normalization
    // db.insertEventsNormalized(normalized)
    db.setConnectorLastSync(provider, new Date().toISOString())

    return { provider, inserted: 0, startedAt, finishedAt: new Date().toISOString(), ok: true, message: 'Synced (no-op placeholder)' }
  } catch (err: any) {
    return { provider, inserted: 0, startedAt, finishedAt: new Date().toISOString(), ok: false, message: String(err?.message || err) }
  }
}

export async function runAllConnectors(db: Database): Promise<{ totalInserted: number; results: IngestResult[] }> {
  const results: IngestResult[] = []
  let total = 0
  for (const p of KNOWN_PROVIDERS) {
    const cfg = db.getConnectorConfig(p)
    if (!cfg) continue
    const res = await ingestProvider(db, p)
    results.push(res)
    total += res.inserted
  }
  return { totalInserted: total, results }
}

export function getConnectorStatus(db: Database, provider: Provider): { provider: Provider; lastSync: string | null } {
  return { provider, lastSync: db.getConnectorLastSync(provider) }
}

export function listConnectorStatuses(db: Database): Array<{ provider: Provider; lastSync: string | null }> {
  return KNOWN_PROVIDERS.map((p) => ({ provider: p, lastSync: db.getConnectorLastSync(p) }))
}
