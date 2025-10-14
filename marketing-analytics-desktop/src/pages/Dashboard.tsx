import { useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from 'recharts'

type WidgetDef =
  | { kind: 'kpis'; metrics: Array<'revenue' | 'spend' | 'clicks' | 'leads' | 'opportunities' | 'impressions'> }
  | { kind: 'bar'; title: string; groupBy: 'channel' | 'campaign' | 'provider'; metrics: Array<'revenue' | 'spend'>; top?: number }
  | { kind: 'line'; title: string; metric: 'revenue' | 'spend' | 'clicks'; groupBy?: 'date' }

export function Dashboard() {
  const [range, setRange] = useState({ from: dayjs().subtract(30, 'day').format('YYYY-MM-DD'), to: dayjs().format('YYYY-MM-DD') })
  const [widgets, setWidgets] = useState<WidgetDef[]>([
    { kind: 'kpis', metrics: ['revenue', 'spend', 'leads', 'opportunities', 'clicks'] },
    { kind: 'bar', title: 'Revenue and Spend by Channel', groupBy: 'channel', metrics: ['revenue', 'spend'], top: 10 },
  ])

  const [kpiData, setKpiData] = useState<any>({})
  const [barData, setBarData] = useState<any[]>([])
  const [lineData, setLineData] = useState<any[]>([])
  const [filters, setFilters] = useState<{ channel: string[]; campaign: string[]; provider: string[] }>({ channel: [], campaign: [], provider: [] })
  const [options, setOptions] = useState<{ channel: string[]; campaign: string[]; provider: string[] }>({ channel: [], campaign: [], provider: [] })

  useEffect(() => {
    Promise.all([
      window.api.distinctValues({ field: 'channel', from: range.from, to: range.to, limit: 1000 }),
      window.api.distinctValues({ field: 'campaign', from: range.from, to: range.to, limit: 1000 }),
      window.api.distinctValues({ field: 'provider', from: range.from, to: range.to, limit: 1000 }),
    ]).then(([channel, campaign, provider]) => setOptions({ channel, campaign, provider }))
  }, [range.from, range.to])

  useEffect(() => {
    // Load KPI aggregate
    const needKpis = widgets.find((w) => w.kind === 'kpis') as Extract<WidgetDef, { kind: 'kpis' }> | undefined
    if (needKpis) {
      window.api
        .queryMetrics({ from: range.from, to: range.to, metrics: needKpis.metrics, filters })
        .then((rows) => setKpiData(rows?.[0] || {}))
    }

    // Load Bar group aggregate
    const bar = widgets.find((w) => w.kind === 'bar') as Extract<WidgetDef, { kind: 'bar' }> | undefined
    if (bar) {
      window.api
        .queryMetrics({ from: range.from, to: range.to, groupBy: bar.groupBy, metrics: bar.metrics, orderBy: { field: 'revenue', dir: 'desc' as const }, limit: bar.top ?? 10, filters })
        .then((rows) => setBarData(rows || []))
    } else {
      setBarData([])
    }

    const line = widgets.find((w) => w.kind === 'line') as Extract<WidgetDef, { kind: 'line' }> | undefined
    if (line) {
      window.api
        .queryMetrics({ from: range.from, to: range.to, groupBy: 'date', metrics: [line.metric], filters })
        .then((rows) => setLineData(rows?.map((r) => ({ date: r.group, value: r[line.metric] })) || []))
    } else {
      setLineData([])
    }
  }, [range.from, range.to, JSON.stringify(widgets), JSON.stringify(filters)])

  const channelChartData = useMemo(() => barData.map((c) => ({ name: c.group, revenue: c.revenue, spend: c.spend })), [barData])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Dashboard</h2>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label>
          From
          <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label>
          To
          <input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
        {/* Filters */}
        <div style={{ display: 'flex', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, color: '#666' }}>Channels</div>
            <select multiple size={Math.min(6, Math.max(3, options.channel.length))} value={filters.channel} onChange={(e) => {
              const selected = Array.from(e.target.selectedOptions).map((o) => o.value)
              setFilters((f) => ({ ...f, channel: selected }))
            }}>
              {options.channel.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#666' }}>Campaigns</div>
            <select multiple size={Math.min(6, Math.max(3, options.campaign.length))} value={filters.campaign} onChange={(e) => {
              const selected = Array.from(e.target.selectedOptions).map((o) => o.value)
              setFilters((f) => ({ ...f, campaign: selected }))
            }}>
              {options.campaign.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#666' }}>Providers</div>
            <select multiple size={Math.min(6, Math.max(3, options.provider.length))} value={filters.provider} onChange={(e) => {
              const selected = Array.from(e.target.selectedOptions).map((o) => o.value)
              setFilters((f) => ({ ...f, provider: selected }))
            }}>
              {options.provider.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button onClick={async () => {
            const name = prompt('Save as view name?')
            if (!name) return
            await window.api.views.create(name, '/dashboard', { range, widgets })
            alert('Saved')
          }}>Save View</button>
          <button onClick={async () => {
            const views = await window.api.views.list('/dashboard')
            if (!views.length) return alert('No saved views')
            const names = views.map((v, i) => `${i + 1}. ${v.name}`).join('\n')
            const pick = prompt(`Pick a view to load:\n${names}`)
            const idx = pick ? Number(pick) - 1 : -1
            const v = views[idx]
            if (!v) return
            try {
              const state = JSON.parse(v.stateJson || '{}')
              if (state.range) setRange(state.range)
              if (state.widgets) setWidgets(state.widgets)
            } catch {}
          }}>Load View</button>
        </div>
      </div>

      {/* Widget toolbar */}
      <WidgetToolbar onAdd={(w) => setWidgets((list) => [...list, w])} />

      {/* Widget list with simple config */}
      {widgets.map((w, idx) => (
        <section key={idx} style={{ border: '1px solid #eee', borderRadius: 8, padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <strong style={{ flex: 1 }}>{w.kind === 'kpis' ? 'KPIs' : w.title || 'Widget'}</strong>
            <button onClick={() => setWidgets((list) => list.filter((_, i) => i !== idx))}>Remove</button>
          </div>
          {w.kind === 'kpis' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
              <Kpi title="Revenue" value={`$${Number(kpiData?.revenue || 0).toFixed(0)}`} />
              <Kpi title="Spend" value={`$${Number(kpiData?.spend || 0).toFixed(0)}`} />
              <Kpi title="Leads" value={Number(kpiData?.leads || 0).toString()} />
              <Kpi title="Opportunities" value={Number(kpiData?.opportunities || 0).toString()} />
              <Kpi title="Clicks" value={Number(kpiData?.clicks || 0).toString()} />
            </div>
          )}
          {w.kind === 'bar' && (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                <label>Group by
                  <select value={w.groupBy} onChange={(e) => setWidgets((list) => list.map((it, i) => i === idx ? { ...w, groupBy: e.target.value as any } : it))}>
                    <option value="channel">channel</option>
                    <option value="campaign">campaign</option>
                    <option value="provider">provider</option>
                  </select>
                </label>
                <label>Top N
                  <input type="number" value={w.top ?? 10} onChange={(e) => setWidgets((list) => list.map((it, i) => i === idx ? { ...w, top: Number(e.target.value || 10) } : it))} style={{ width: 80, marginLeft: 8 }} />
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={w.metrics.includes('revenue')} onChange={(e) => setWidgets((list) => list.map((it, i) => i === idx ? { ...w, metrics: e.target.checked ? Array.from(new Set([...w.metrics, 'revenue'])) : w.metrics.filter((m) => m !== 'revenue') } : it))} /> Revenue
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={w.metrics.includes('spend')} onChange={(e) => setWidgets((list) => list.map((it, i) => i === idx ? { ...w, metrics: e.target.checked ? Array.from(new Set([...w.metrics, 'spend'])) : w.metrics.filter((m) => m !== 'spend') } : it))} /> Spend
                </label>
              </div>
              <div style={{ height: 320 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={channelChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    {w.metrics.includes('revenue') && <Bar dataKey="revenue" fill="#82ca9d" name="Revenue" />}
                    {w.metrics.includes('spend') && <Bar dataKey="spend" fill="#8884d8" name="Spend" />}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
          {w.kind === 'line' && (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                <label>Metric
                  <select value={w.metric} onChange={(e) => setWidgets((list) => list.map((it, i) => i === idx ? { ...w, metric: e.target.value as any } : it))}>
                    <option value="revenue">revenue</option>
                    <option value="spend">spend</option>
                    <option value="clicks">clicks</option>
                  </select>
                </label>
              </div>
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={lineData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="value" stroke="#8884d8" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </section>
      ))}

      {/* KPIs */}
      {widgets.some((w) => w.kind === 'kpis') && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
          <Kpi title="Revenue" value={`$${Number(kpiData?.revenue || 0).toFixed(0)}`} />
          <Kpi title="Spend" value={`$${Number(kpiData?.spend || 0).toFixed(0)}`} />
          <Kpi title="Leads" value={Number(kpiData?.leads || 0).toString()} />
          <Kpi title="Opportunities" value={Number(kpiData?.opportunities || 0).toString()} />
          <Kpi title="Clicks" value={Number(kpiData?.clicks || 0).toString()} />
        </div>
      )}

      {/* Bar chart */}
      {widgets.some((w) => w.kind === 'bar') && (
        <section>
          <h3>Revenue and Spend by Channel</h3>
          <div style={{ height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={channelChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="revenue" fill="#82ca9d" name="Revenue" />
                <Bar dataKey="spend" fill="#8884d8" name="Spend" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Line chart (optional) */}
      {widgets.some((w) => w.kind === 'line') && (
        <section>
          <h3>Trend</h3>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="value" stroke="#8884d8" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  )
}

function Kpi({ title, value }: { title: string; value: string }) {
  return (
    <div style={{ padding: 12, background: '#fafafa', border: '1px solid #eee', borderRadius: 8 }}>
      <div style={{ fontSize: 12, color: '#666' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 600 }}>{value}</div>
    </div>
  )
}

function WidgetToolbar({ onAdd }: { onAdd: (w: WidgetDef) => void }) {
  const [type, setType] = useState<'kpis' | 'bar' | 'line'>('kpis')
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <label>Add widget
        <select value={type} onChange={(e) => setType(e.target.value as any)} style={{ marginLeft: 8 }}>
          <option value="kpis">KPIs</option>
          <option value="bar">Bar (by group)</option>
          <option value="line">Line (time series)</option>
        </select>
      </label>
      <button onClick={() => {
        if (type === 'kpis') onAdd({ kind: 'kpis', metrics: ['revenue', 'spend', 'clicks', 'leads', 'opportunities'] })
        if (type === 'bar') onAdd({ kind: 'bar', title: 'Bar', groupBy: 'channel', metrics: ['revenue', 'spend'], top: 10 })
        if (type === 'line') onAdd({ kind: 'line', title: 'Trend', metric: 'revenue', groupBy: 'date' })
      }}>Add</button>
    </div>
  )
}
