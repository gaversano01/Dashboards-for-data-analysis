import { useEffect, useState } from 'react'

const PROVIDERS = ['google_ads', 'ga4', 'meta', 'linkedin'] as const

type Provider = typeof PROVIDERS[number]

export function Connectors() {
  const [provider, setProvider] = useState<Provider>('google_ads')
  const [config, setConfig] = useState<{ clientId: string; clientSecret: string; redirectUri: string; scopes: string }>({ clientId: '', clientSecret: '', redirectUri: '', scopes: '' })
  const [token, setToken] = useState<{ accessToken: string; refreshToken?: string; expiryEpoch?: number } | null>(null)
  const [msg, setMsg] = useState<string>('')

  useEffect(() => {
    window.api.connectors.getConfig(provider).then((c) => {
      if (c) setConfig({ clientId: c.clientId, clientSecret: c.clientSecret, redirectUri: c.redirectUri, scopes: c.scopes.join(' ') })
      else setConfig({ clientId: '', clientSecret: '', redirectUri: '', scopes: '' })
    })
    window.api.connectors.getToken(provider).then((t) => setToken(t as any))
  }, [provider])

  const saveCfg = async () => {
    await window.api.connectors.saveConfig(provider, { clientId: config.clientId, clientSecret: config.clientSecret, redirectUri: config.redirectUri, scopes: config.scopes.split(' ').filter(Boolean) })
    setMsg('Saved config')
  }

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 720 }}>
      <h2>Connectors</h2>
      <p style={{ color: '#555' }}>Configure OAuth apps and tokens. Data fetch jobs will be added to pull campaigns and spend into the unified table.</p>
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
        <div>Access: {token?.accessToken ? token.accessToken.slice(0, 8) + '…' : '—'}</div>
        <div>Refresh: {token?.refreshToken ? token.refreshToken.slice(0, 8) + '…' : '—'}</div>
        <div>Expiry: {token?.expiryEpoch ? new Date(token.expiryEpoch * 1000).toISOString() : '—'}</div>
        <small>OAuth login flow stub: a future update will start the provider login and store tokens automatically.</small>
      </fieldset>

      {msg && <div>{msg}</div>}
    </div>
  )
}
