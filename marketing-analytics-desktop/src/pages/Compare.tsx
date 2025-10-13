import { useEffect, useState } from 'react'
import dayjs from 'dayjs'

export function Compare() {
  const [range, setRange] = useState({ from: dayjs().subtract(30, 'day').format('YYYY-MM-DD'), to: dayjs().format('YYYY-MM-DD') })
  const [channels, setChannels] = useState<any[]>([])

  useEffect(() => {
    window.api.compareChannels(range).then(setChannels)
  }, [range.from, range.to])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Channel Comparison</h2>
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
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>Channel</Th>
            <Th>Spend</Th>
            <Th>Leads</Th>
            <Th>Opportunities</Th>
            <Th>Revenue</Th>
            <Th>ROAS</Th>
          </tr>
        </thead>
        <tbody>
          {channels.map((c) => (
            <tr key={c.channel}>
              <Td>{c.channel}</Td>
              <Td>${Number(c.spend || 0).toFixed(0)}</Td>
              <Td>{c.leads}</Td>
              <Td>{c.opportunities}</Td>
              <Td>${Number(c.revenue || 0).toFixed(0)}</Td>
              <Td>{Number(c.spend) > 0 ? (Number(c.revenue) / Number(c.spend)).toFixed(2) : '—'}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Th({ children }: { children: any }) {
  return <th style={{ textAlign: 'left', borderBottom: '1px solid #eee', padding: 8 }}>{children}</th>
}
function Td({ children }: { children: any }) {
  return <td style={{ borderBottom: '1px solid #f5f5f5', padding: 8 }}>{children}</td>
}
