export interface Api {
  importCsv: (filePath: string, mapping: Record<string, string>) => Promise<{ inserted: number }>
  addCsvSource: (filePath: string, mapping: Record<string, string>) => Promise<{ id: number }>
  listSources: () => Promise<Array<{ id: number; type: string; filePath?: string; mapping: Record<string, string> }>>
  runAllSources: () => Promise<{ totalImported: number }>
  connectors: {
    saveConfig: (provider: string, config: { clientId: string; clientSecret: string; redirectUri: string; scopes: string[] }) => Promise<{ ok: boolean }>
    getConfig: (provider: string) => Promise<null | { provider: string; clientId: string; clientSecret: string; redirectUri: string; scopes: string[] }>
    saveToken: (provider: string, token: { accessToken: string; refreshToken?: string; expiryEpoch?: number }) => Promise<{ ok: boolean }>
    getToken: (provider: string) => Promise<null | { provider: string; accessToken: string; refreshToken?: string; expiryEpoch?: number }>
  }
  scheduler: {
    get: () => Promise<{ minutes: number }>
    set: (minutes: number) => Promise<{ ok: boolean }>
  }
  views: {
    create: (name: string, route: string, state: unknown) => Promise<{ id: number }>
    list: (route?: string) => Promise<Array<{ id: number; name: string; route: string; stateJson: string; createdAt: string }>>
    delete: (id: number) => Promise<{ ok: boolean }>
  }
  getSummary: (range: { from: string; to: string }) => Promise<any>
  compareChannels: (range: { from: string; to: string }) => Promise<any[]>
  funnel: (range: { from: string; to: string }) => Promise<Array<{ stage: string; value: number }>>
  budgetAdvice: (range: { from: string; to: string }, budget: number) => Promise<{ budget: number; allocations: Array<{ channel: string; amount: number }> }>
  queryMetrics: (payload: {
    from: string
    to: string
    groupBy?: 'channel' | 'campaign' | 'date' | 'provider'
    metrics: Array<'impressions' | 'clicks' | 'spend' | 'leads' | 'opportunities' | 'revenue'>
    filters?: { channel?: string[]; campaign?: string[]; provider?: string[] }
    orderBy?: { field: 'group' | 'impressions' | 'clicks' | 'spend' | 'leads' | 'opportunities' | 'revenue'; dir: 'asc' | 'desc' }
    limit?: number
  }) => Promise<Array<any>>
  distinctValues: (payload: { field: 'channel' | 'campaign' | 'provider'; from?: string; to?: string; q?: string; limit?: number }) => Promise<string[]>
  openExternal: (url: string) => Promise<boolean>
}

declare global {
  interface Window {
    api: Api
  }
}
