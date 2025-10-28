import { Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/Navbar.jsx'
import StarsPage from './pages/StarsPage.jsx'
import WavesPage from './pages/WavesPage.jsx'
import WorldsPage from './pages/WorldsPage.jsx'

export default function App() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 py-6">
        <Routes>
          <Route path="/" element={<Navigate to="/stars" replace />} />
          <Route path="/stars" element={<StarsPage />} />
          <Route path="/waves" element={<WavesPage />} />
          <Route path="/worlds" element={<WorldsPage />} />
        </Routes>
      </main>
    </div>
  )
}
