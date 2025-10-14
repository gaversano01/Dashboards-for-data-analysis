import './App.css'
import { BrowserRouter, Link, Route, Routes, Navigate } from 'react-router-dom'
import { Dashboard } from './pages/Dashboard'
import { Compare } from './pages/Compare'
import { Funnel } from './pages/Funnel'
import { Budget } from './pages/Budget'
import { DataSources } from './pages/DataSources'
import { Connectors } from './pages/Connectors'

function App() {
  return (
    <BrowserRouter>
      <div style={{ display: 'flex', height: '100vh' }}>
        <nav style={{ width: 240, borderRight: '1px solid #eee', padding: 16 }}>
          <h3>Marketing Analytics</h3>
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
            <li>
              <Link to="/dashboard">Dashboard</Link>
            </li>
            <li>
              <Link to="/compare">Channel Comparison</Link>
            </li>
            <li>
              <Link to="/funnel">Funnel</Link>
            </li>
            <li>
              <Link to="/budget">Budget Advisor</Link>
            </li>
            <li>
              <Link to="/data-sources">Data Sources</Link>
            </li>
            <li>
              <Link to="/connectors">Connectors</Link>
            </li>
          </ul>
        </nav>
        <main style={{ flex: 1, padding: 16, overflow: 'auto' }}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/funnel" element={<Funnel />} />
            <Route path="/budget" element={<Budget />} />
            <Route path="/data-sources" element={<DataSources />} />
            <Route path="/connectors" element={<Connectors />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
