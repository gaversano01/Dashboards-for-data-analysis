import { useEffect, useRef, useState } from 'react'

export function DataSources() {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [mapping, setMapping] = useState<Record<string, string>>({
    date: 'date',
    channel: 'channel',
    campaign: 'campaign',
    impressions: 'impressions',
    clicks: 'clicks',
    spend: 'spend',
    leads: 'leads',
    opportunities: 'opportunities',
    revenue: 'revenue',
  })
  const [result, setResult] = useState<string | null>(null)
  const [minutes, setMinutes] = useState<number>(0)

  // Load scheduler value on first render
  useEffect(() => {
    window.api.scheduler.get().then((r) => setMinutes(r.minutes))
  }, [])

  const handleImport = async () => {
    const file = fileRef.current?.files?.[0]
    if (!file) return
    // For a desktop app, we'll ask user to input a path for now
    // In a fuller app, use a file dialog via IPC
    const path = (file as any).path || ''
    if (!path) {
      setResult('Could not read file path. Please drag-drop or enter path.')
      return
    }
    const res = await window.api.importCsv(path, mapping)
    setResult(`Imported ${res.inserted} rows`)
    await window.api.addCsvSource(path, mapping)
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <h2>Data Sources</h2>
      <div style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
        <input type="file" ref={fileRef} accept=".csv" onDrop={(e) => {
          e.preventDefault()
          const file = e.dataTransfer.files?.[0]
          if (file && fileRef.current) {
            fileRef.current.files = e.dataTransfer.files as any
          }
        }} onDragOver={(e) => e.preventDefault()} />
        <details>
          <summary>Field Mapping</summary>
          <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 8, alignItems: 'center' }}>
            {Object.keys(mapping).map((k) => (
              <>
                <label key={`${k}-label`}>{k}</label>
                <input key={`${k}-input`} value={mapping[k]} onChange={(e) => setMapping((m) => ({ ...m, [k]: e.target.value }))} />
              </>
            ))}
          </div>
        </details>
        <button onClick={handleImport}>Import CSV</button>
        <button onClick={async () => {
          const [csvRes, connRes] = await Promise.all([
            window.api.runAllSources(),
            window.api.connectors.ingestAll().catch(() => ({ totalInserted: 0 })),
          ])
          const total = Number(csvRes.totalImported || 0) + Number((connRes as any).totalInserted || 0)
          setResult(`Auto-refresh imported ${total} rows`)
        }}>Run Auto-Refresh Now</button>
        <button onClick={async () => {
          const res = await window.api.loadSampleData(60)
          setResult(`Inserted ${res.inserted} sample rows`)
        }}>Import Sample Data</button>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label>Auto-refresh every (minutes)</label>
          <input type="number" value={minutes} onChange={(e) => setMinutes(Number(e.target.value || 0))} style={{ width: 100 }} />
          <button onClick={() => window.api.scheduler.set(minutes).then(() => setResult(`Scheduler set to ${minutes} minutes`))}>Save</button>
        </div>
        {result && <div>{result}</div>}
      </div>
    </div>
  )
}
