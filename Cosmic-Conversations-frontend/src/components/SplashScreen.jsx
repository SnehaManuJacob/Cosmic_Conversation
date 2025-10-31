// src/components/SplashScreen.jsx
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

export default function SplashScreen({ onFinish }) {
  const [show, setShow] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setShow(false);
      onFinish?.();
    }, 3500);
    return () => clearTimeout(t);
  }, [onFinish]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-[9999] overflow-hidden"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.6, ease: "easeInOut" } }}
        >
          {/* Cosmic gradient backdrop */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#050510] via-[#09091a] to-[#0b0b12]" />

          {/* Soft aurora blobs */}
          <div className="pointer-events-none absolute -top-20 -left-32 w-[60vw] h-[60vw] rounded-full mix-blend-screen blur-3xl opacity-40"
               style={{ background: "radial-gradient(closest-side, #7c3aed66, transparent 70%)" }} />
          <div className="pointer-events-none absolute -bottom-24 -right-24 w-[55vw] h-[55vw] rounded-full mix-blend-screen blur-3xl opacity-40"
               style={{ background: "radial-gradient(closest-side, #22d3ee55, transparent 70%)" }} />

          {/* Starfield (pure CSS, very light) */}
          <div className="absolute inset-0 overflow-hidden">
            <Stars />
          </div>

          {/* Subtle drifting wave-lines (SVG) */}
          <div className="absolute inset-x-0 bottom-0 opacity-30">
            <WaveLines />
          </div>

          {/* Centerpiece */}
          <div className="relative h-full w-full flex items-center justify-center p-6">
            <motion.div
              initial="hidden"
              animate="show"
              variants={{
                hidden: { opacity: 0, y: 10 },
                show: { opacity: 1, y: 0, transition: { staggerChildren: 0.15 } },
              }}
              className="text-center max-w-3xl"
            >
              {/* Logo dot */}
              <motion.div
                variants={{ hidden: { scale: 0.6, opacity: 0 }, show: { scale: 1, opacity: 1 } }}
                className="mx-auto mb-5 h-10 w-10 rounded-full"
                style={{
                  background:
                    "conic-gradient(from 180deg, #22d3ee, #6366f1, #8b5cf6, #22d3ee)",
                }}
              />

              {/* Title */}
              <motion.h1
                variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                className="text-4xl md:text-6xl font-extrabold leading-tight tracking-wide bg-clip-text text-transparent"
                style={{
                  backgroundImage:
                    "linear-gradient(90deg, #22d3ee 0%, #60a5fa 35%, #8b5cf6 70%, #a78bfa 100%)",
                }}
              >
                Cosmic Conversations
              </motion.h1>

              {/* Tagline */}
              <motion.p
                variants={{ hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}
                className="mt-3 text-sm md:text-base text-neutral-300"
              >
                an <span className="text-indigo-300">ML project</span> about{" "}
                <span className="text-yellow-300">stars</span>,{" "}
                <span className="text-sky-300">waves</span>, and{" "}
                <span className="text-emerald-300">worlds</span>
              </motion.p>

              {/* Three icons: Stars → Waves → Worlds */}
              <motion.div
                variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
                className="mt-6 flex items-center justify-center gap-5 text-xl"
              >
                <Badge>⭐</Badge>
                <motion.div
                  initial={{ width: 0, opacity: 0.3 }}
                  animate={{ width: 40, opacity: 0.6 }}
                  transition={{ delay: 0.5, duration: 0.6 }}
                  className="h-px bg-gradient-to-r from-transparent via-white/50 to-transparent"
                />
                <Badge>🌊</Badge>
                <motion.div
                  initial={{ width: 0, opacity: 0.3 }}
                  animate={{ width: 40, opacity: 0.6 }}
                  transition={{ delay: 0.7, duration: 0.6 }}
                  className="h-px bg-gradient-to-r from-transparent via-white/50 to-transparent"
                />
                <Badge>🪐</Badge>
              </motion.div>

              {/* Progress shimmer */}
              <motion.div
                aria-hidden
                className="relative mx-auto mt-8 h-1 w-48 overflow-hidden rounded-full bg-white/10"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
              >
                <motion.span
                  className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-white/50 to-white/0"
                  initial={{ x: "-120%" }}
                  animate={{ x: "220%" }}
                  transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
                />
              </motion.div>

              {/* Skip button */}
              <motion.button
                onClick={() => {
                  setShow(false);
                  onFinish?.();
                }}
                className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-1.5 text-sm text-neutral-200 hover:bg-white/5"
                whileTap={{ scale: 0.98 }}
              >
                Enter now
                <span className="opacity-70">→</span>
              </motion.button>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- tiny pieces ---------- */

function Badge({ children }) {
  return (
    <motion.div
      initial={{ y: 6, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 180, damping: 16 }}
      className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white/90 shadow-[0_0_20px_rgba(255,255,255,0.06)]"
    >
      {children}
    </motion.div>
  );
}

function Stars() {
  // CSS-driven starfield with parallax twinkle
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 animate-[twinkle_3s_ease-in-out_infinite] opacity-70"
           style={{ boxShadow: makeStarShadow(120) }} />
      <div className="absolute inset-0 animate-[twinkle_4.6s_ease-in-out_infinite] opacity-40"
           style={{ boxShadow: makeStarShadow(90) }} />
      <style>
        {`
        @keyframes twinkle {
          0%, 100% { transform: translateY(0px); filter: brightness(0.9); }
          50% { transform: translateY(-0.6px); filter: brightness(1.25); }
        }
        `}
      </style>
    </div>
  );
}
function makeStarShadow(n = 100) {
  // produce randomized box-shadow star positions
  const stars = Array.from({ length: n }).map(() => {
    const x = Math.floor(Math.random() * 100);
    const y = Math.floor(Math.random() * 100);
    const blur = (Math.random() * 1.8).toFixed(2);
    const color = Math.random() < 0.85 ? "rgba(255,255,255,0.9)" : "rgba(147,197,253,0.9)"; // white / soft blue
    return `${x}vw ${y}vh ${blur}px ${color}`;
  });
  return stars.join(", ");
}

function WaveLines() {
  return (
    <motion.svg
      viewBox="0 0 1200 200"
      className="w-full h-32"
      initial={{ y: 10, opacity: 0.7 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 1.2, ease: "easeOut" }}
    >
      <motion.path
        d="M0 120 Q 150 80, 300 120 T 600 120 T 900 120 T 1200 120"
        fill="none"
        stroke="url(#g1)"
        strokeWidth="2"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 2.2, ease: "easeInOut" }}
      />
      <motion.path
        d="M0 140 Q 150 100, 300 140 T 600 140 T 900 140 T 1200 140"
        fill="none"
        stroke="url(#g2)"
        strokeWidth="2"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 2.2, ease: "easeInOut", delay: 0.15 }}
      />
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.6" />
        </linearGradient>
      </defs>
    </motion.svg>
  );
}
