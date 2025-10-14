import { useEffect, useState } from 'react'
import dayjs from 'dayjs'

export function Budget() {
  const [range, setRange] = useState({ from: dayjs().subtract(90, 'day').format('YYYY-MM-DD'), to: dayjs().format('YYYY-MM-DD') })
  const [budget, setBudget] = useState(10000)
  const [model, setModel] = useState<'roi' | 'cpl' | 'cac'>('roi')
  const [targetCpl, setTargetCpl] = useState<number | undefined>(undefined)
  const [targetCac, setTargetCac] = useState<number | undefined>(undefined)
  const [advice, setAdvice] = useState<{ budget: number; allocations: Array<{ channel: string; amount: number }> } | null>(null)

  useEffect(() => {
    // Placeholder: existing IPC does not yet accept options
    window.api.budgetAdvice(range, budget).then(setAdvice)
  }, [range.from, range.to, budget, model, targetCpl, targetCac])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Budget Advisor</h2>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <label>
          From
          <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label>
          Model
          <select value={model} onChange={(e) => setModel(e.target.value as any)}>
            <option value="roi">ROI</option>
            <option value="cpl">CPL</option>
            <option value="cac">CAC</option>
          </select>
        </label>
        {model === 'cpl' && (
          <label>
            Target CPL
            <input type="number" value={targetCpl ?? ''} onChange={(e) => setTargetCpl(e.target.value ? Number(e.target.value) : undefined)} />
          </label>
        )}
        {model === 'cac' && (
          <label>
            Target CAC
            <input type="number" value={targetCac ?? ''} onChange={(e) => setTargetCac(e.target.value ? Number(e.target.value) : undefined)} />
          </label>
        )}
        <label>
          To
          <input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
        <label>
          Budget
          <input type="number" value={budget} onChange={(e) => setBudget(Number(e.target.value || 0))} />
        </label>
      </div>
      {advice && (
        <table style={{ width: '100%', borderCollapse: 'collapse', maxWidth: 720 }}>
          <thead>
            <tr>
              <Th>Channel</Th>
              <Th>Allocation</Th>
            </tr>
          </thead>
          <tbody>
            {advice.allocations.map((a) => (
              <tr key={a.channel}>
                <Td>{a.channel}</Td>
                <Td>${a.amount.toFixed(0)}</Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <Td>Total</Td>
              <Td>${advice.allocations.reduce((sum, a) => sum + a.amount, 0).toFixed(0)}</Td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  )
}

function Th({ children }: { children: any }) {
  return <th style={{ textAlign: 'left', borderBottom: '1px solid #eee', padding: 8 }}>{children}</th>
}
function Td({ children }: { children: any }) {
  return <td style={{ borderBottom: '1px solid #f5f5f5', padding: 8 }}>{children}</td>
}
