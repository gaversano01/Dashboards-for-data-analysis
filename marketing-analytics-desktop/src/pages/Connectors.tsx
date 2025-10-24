import { useEffect, useState } from 'react'

const PROVIDERS = ['google_ads', 'ga4', 'meta', 'linkedin'] as const

type Provider = typeof PROVIDERS[number]

export function Connectors() {
  const [provider, setProvider] = useState<Provider>('google_ads')
  const [config, setConfig] = useState<{ clientId: string; clientSecret: string; redirectUri: string; scopes: string }>({ clientId: '', clientSecret: '', redirectUri: '', scopes: '' })
  const [token, setToken] = useState<{ accessToken: string; refreshToken?: string; expiryEpoch?: number } | null>(null)
  const [msg, setMsg] = useState<string>('')
  const [statusAll, setStatusAll] = useState<Array<{ provider: string; lastSync: string | null }>>([])

  useEffect(() => {
    window.api.connectors.getConfig(provider).then((c) => {
      if (c) setConfig({ clientId: c.clientId, clientSecret: c.clientSecret, redirectUri: c.redirectUri, scopes: c.scopes.join(' ') })
      else setConfig({ clientId: '', clientSecret: '', redirectUri: '', scopes: '' })
    })
    window.api.connectors.getToken(provider).then((t) => setToken(t as any))
    window.api.connectors.statusAll().then(setStatusAll)
  }, [provider])

  const saveCfg = async () => {
    await window.api.connectors.saveConfig(provider, { clientId: config.clientId, clientSecret: config.clientSecret, redirectUri: config.redirectUri, scopes: config.scopes.split(' ').filter(Boolean) })
    setMsg('Saved config')
  }

  const saveToken = async () => {
    if (!token?.accessToken) return
    await window.api.connectors.saveToken(provider, token)
    setMsg('Saved token')
  }

  const ingestNow = async () => {
    const res = await window.api.connectors.ingestOne(provider)
    setMsg(res.ok ? `Ingested ${res.inserted} rows` : `Failed: ${res.message}`)
    const statuses = await window.api.connectors.statusAll()
    setStatusAll(statuses)
  }

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 720 }}>
      <h2>Connectors</h2>
      <div style={{ display: 'flex', gap: 8 }}>
        <label>Provider</label>
        <select value={provider} onChange={(e) => setProvider(e.target.value as Provider)}>
          {PROVIDERS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>

      <fieldset style={{ display: 'grid', gap: 8 }}>
        <legend>OAuth App Config</legend>
        <input placeholder="Client ID" value={config.clientId} onChange={(e) => setConfig({ ...config, clientId: e.target.value })} />
        <input placeholder="Client Secret" value={config.clientSecret} onChange={(e) => setConfig({ ...config, clientSecret: e.target.value })} />
        <input placeholder="Redirect URI" value={config.redirectUri} onChange={(e) => setConfig({ ...config, redirectUri: e.target.value })} />
        <input placeholder="Scopes (space-separated)" value={config.scopes} onChange={(e) => setConfig({ ...config, scopes: e.target.value })} />
        <div>
          <button onClick={saveCfg}>Save</button>
        </div>
      </fieldset>

      <fieldset style={{ display: 'grid', gap: 8 }}>
        <legend>Token</legend>
        <input placeholder="Access Token" value={token?.accessToken || ''} onChange={(e) => setToken((t) => ({ ...(t || {} as any), accessToken: e.target.value }))} />
        <input placeholder="Refresh Token" value={token?.refreshToken || ''} onChange={(e) => setToken((t) => ({ ...(t || {} as any), refreshToken: e.target.value }))} />
        <input placeholder="Expiry (epoch seconds)" value={token?.expiryEpoch || ''} onChange={(e) => setToken((t) => ({ ...(t || {} as any), expiryEpoch: e.target.value ? Number(e.target.value) : undefined }))} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={saveToken}>Save Token</button>
          <button onClick={ingestNow}>Ingest Now</button>
        </div>
        <div>Access: {token?.accessToken ? token.accessToken.slice(0, 8) + '…' : '—'}</div>
        <div>Refresh: {token?.refreshToken ? token.refreshToken.slice(0, 8) + '…' : '—'}</div>
        <div>Expiry: {token?.expiryEpoch ? new Date(token.expiryEpoch * 1000).toISOString() : '—'}</div>
        <small>OAuth login flow will be added to open provider auth in browser and capture redirect.</small>
      </fieldset>

      <section>
        <h3>Status</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #eee', padding: 8 }}>Provider</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #eee', padding: 8 }}>Last Sync</th>
            </tr>
          </thead>
          <tbody>
            {statusAll.map((s) => (
              <tr key={s.provider}>
                <td style={{ borderBottom: '1px solid #f5f5f5', padding: 8 }}>{s.provider}</td>
                <td style={{ borderBottom: '1px solid #f5f5f5', padding: 8 }}>{s.lastSync ? new Date(s.lastSync).toLocaleString() : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {msg && <div>{msg}</div>}
    </div>
  )
}
