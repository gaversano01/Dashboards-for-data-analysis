import { useEffect, useState } from 'react'
import dayjs from 'dayjs'

export function Funnel() {
  const [range, setRange] = useState({ from: dayjs().subtract(30, 'day').format('YYYY-MM-DD'), to: dayjs().format('YYYY-MM-DD') })
  const [funnel, setFunnel] = useState<Array<{ stage: string; value: number }>>([])

  useEffect(() => {
    window.api.funnel(range).then(setFunnel)
  }, [range.from, range.to])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Funnel</h2>
      <div style={{ display: 'flex', gap: 16 }}>
        <label>
          From
          <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label>
          To
          <input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
      </div>
      <div style={{ display: 'grid', gap: 8, maxWidth: 720 }}>
        {funnel.map((s) => (
          <div key={s.stage}>
            <div style={{ fontSize: 12, color: '#666' }}>{s.stage}</div>
            <div style={{ height: 18, background: '#eee', borderRadius: 8 }}>
              <div style={{ width: `${Math.min(100, s.value ? (s.value / (funnel[0]?.value || s.value)) * 100 : 0)}%`, height: '100%', background: '#4caf50', borderRadius: 8 }} />
            </div>
            <div style={{ fontSize: 12 }}>{s.value.toLocaleString()}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
