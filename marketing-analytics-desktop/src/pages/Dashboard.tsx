import { useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'

export function Dashboard() {
  const [range, setRange] = useState({ from: dayjs().subtract(30, 'day').format('YYYY-MM-DD'), to: dayjs().format('YYYY-MM-DD') })
  const [summary, setSummary] = useState<any>({})
  const [channels, setChannels] = useState<any[]>([])
  const [views, setViews] = useState<Array<{ id: number; name: string; route: string; stateJson: string; createdAt: string }>>([])
  const [viewName, setViewName] = useState('')

  useEffect(() => {
    window.api.getSummary(range).then(setSummary)
    window.api.compareChannels(range).then(setChannels)
    window.api.views.list('/dashboard').then(setViews)
  }, [range.from, range.to])

  const channelChartData = useMemo(() => channels.map((c) => ({ name: c.channel, revenue: c.revenue, spend: c.spend })), [channels])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Dashboard</h2>
      <div style={{ display: 'flex', gap: 16 }}>
        <label>
          From
          <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label>
          To
          <input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <input placeholder="View name" value={viewName} onChange={(e) => setViewName(e.target.value)} />
          <button onClick={async () => {
            if (!viewName.trim()) return
            await window.api.views.create(viewName.trim(), '/dashboard', { range })
            setViewName('')
            const list = await window.api.views.list('/dashboard')
            setViews(list)
          }}>Save View</button>
          <select onChange={(e) => {
            const v = views.find((vv) => String(vv.id) === e.target.value)
            if (!v) return
            try {
              const state = JSON.parse(v.stateJson)
              if (state?.range?.from && state?.range?.to) {
                setRange({ from: state.range.from, to: state.range.to })
              }
            } catch {}
          }}>
            <option value="">Load view…</option>
            {views.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
        <Kpi title="Revenue" value={`$${Number(summary?.revenue || 0).toFixed(0)}`} />
        <Kpi title="Spend" value={`$${Number(summary?.spend || 0).toFixed(0)}`} />
        <Kpi title="Leads" value={Number(summary?.leads || 0).toString()} />
        <Kpi title="Opportunities" value={Number(summary?.opportunities || 0).toString()} />
        <Kpi title="Clicks" value={Number(summary?.clicks || 0).toString()} />
      </div>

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
