import { useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import SplashScreen from "./components/SplashScreen.jsx";
import StarsPage from "./pages/StarsPage.jsx";
import WavesPage from "./pages/WavesPage.jsx";
import WorldsPage from "./pages/WorldsPage.jsx";

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      <div
        className={`transition-opacity duration-700 ${
          showSplash ? "opacity-0 pointer-events-none" : "opacity-100"
        }`}
      >
        <Navbar />
        <main className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8 space-y-8">
          <Routes>
            <Route path="/" element={<Navigate to="/stars" replace />} />
            <Route path="/stars" element={<StarsPage />} />
            <Route path="/waves" element={<WavesPage />} />
            <Route path="/worlds" element={<WorldsPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
