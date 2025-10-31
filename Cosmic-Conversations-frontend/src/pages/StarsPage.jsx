import React, { useState, useEffect, useRef } from "react";

export default function StarsPage() {
  const canvasRef = useRef(null);
  const [temp, setTemp] = useState(5800);
  const [radius, setRadius] = useState(1.0);
  const [prediction, setPrediction] = useState(null);
  const [fig, setFig] = useState(null);

  // --- Fetch HR data (Plotly-like figure) ---
  useEffect(() => {
    fetch("/api/stars/data")
      .then((r) => r.json())
      .then((d) => setFig(d.figure || d))
      .catch(() => setFig(null));
  }, []);

  // ---- tiny helpers for spectral mapping (visual only, UI unchanged) ----
  const spectralDefs = [
    { type: "O", tMin: 30000, tMax: 60000, color: "#99ccff", example: "Blue supergiants", lifespan: "≈ 1–10 Myr" },
    { type: "B", tMin: 10000, tMax: 30000, color: "#b3ccff", example: "Rigel", lifespan: "≈ 10–100 Myr" },
    { type: "A", tMin: 7500,  tMax: 10000, color: "#cce6ff", example: "Sirius A", lifespan: "≈ 0.5–2 Gyr" },
    { type: "F", tMin: 6000,  tMax: 7500,  color: "#ffffcc", example: "Procyon A", lifespan: "≈ 2–4 Gyr" },
    { type: "G", tMin: 5200,  tMax: 6000,  color: "#fff5b8", example: "The Sun", lifespan: "≈ 10 Gyr" },
    { type: "K", tMin: 3700,  tMax: 5200,  color: "#ffdd99", example: "Alpha Centauri B", lifespan: "≈ 20–30 Gyr" },
    { type: "M", tMin: 1000,  tMax: 3700,  color: "#ff9999", example: "Proxima Centauri", lifespan: "≈ 100s Gyr–Tyr" },
  ];

  function spectralFromTemp(T) {
    return spectralDefs.find(d => T >= d.tMin && T < d.tMax) || spectralDefs[spectralDefs.length - 1];
  }

  // --- Draw HR Diagram on canvas from fig.data ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fig || !Array.isArray(fig.data)) return;

    // collect points & bounds
    const pts = [];
    let minT = Infinity, maxT = -Infinity, minY = Infinity, maxY = -Infinity;

    for (const trace of fig.data) {
      const xs = trace.x || [];
      const ys = trace.y || [];
      const n = Math.min(xs.length, ys.length);
      for (let i = 0; i < n; i++) {
        const x = Number(xs[i]);     // temperature (K)
        const y = Number(ys[i]);     // log10(L/L☉) or luminosity-like axis
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minT = Math.min(minT, x);
        maxT = Math.max(maxT, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        pts.push({ x, y });
      }
    }
    if (!pts.length) return;

    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 480;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pad = { l: 60, r: 20, t: 30, b: 46 };
    const plotW = width - pad.l - pad.r;
    const plotH = height - pad.t - pad.b;

    // axes: temperature decreases to the right in HR diagrams → invert x
    const xScale = (T) => pad.l + (1 - (T - minT) / (maxT - minT)) * plotW;
    const yScale = (Y) => pad.t + (1 - (Y - minY) / (maxY - minY)) * plotH;

    // grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const y = pad.t + (i / 6) * plotH;
      ctx.moveTo(pad.l, y);
      ctx.lineTo(width - pad.r, y);
    }
    ctx.stroke();

    // points
    ctx.fillStyle = "rgba(200,200,255,0.6)";
    for (const p of pts) {
      const cx = xScale(p.x);
      const cy = yScale(p.y);
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sun marker (T≈5778, logL≈0 if y is log10 L)
    const sunX = xScale(5778);
    const sunY = yScale(0);
    ctx.fillStyle = "#FFD700";
    ctx.beginPath();
    ctx.arc(sunX, sunY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ddd";
    ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto";
    ctx.fillText("Sun", sunX + 8, sunY + 4);

    // Your star marker (use physics relation for log luminosity)
    const logL = Math.log10(Math.pow(radius, 2) * Math.pow(temp / 5778, 4));
    const ux = xScale(temp);
    const uy = yScale(logL);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ux, uy, 7, 0, Math.PI * 2);
    ctx.fill();
  }, [fig, temp, radius]);

  // --- Predict (maps backend → your UI fields) ---
  const handlePredict = async () => {
    try {
      const res = await fetch("/api/stars/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ temperature: Number(temp), radius: Number(radius) }),
      });
      const raw = await res.json();

      // Backend contract: predicted_star_type, estimated_log_luminosity, model_score, note
      const spec = spectralFromTemp(Number(temp));

      // helper: map backend string to spectral letter
      function pickLetterFromBackend(s) {
        if (!s) return null;
        const up = s.toUpperCase();
        if (up.startsWith("O")) return "O";
        if (up.startsWith("B") || up.includes("B/A")) return "B";
        if (up.startsWith("A")) return "A";
        if (up.startsWith("F")) return "F";
        if (up.startsWith("G")) return "G";
        if (up.startsWith("K")) return "K";
        if (up.startsWith("M")) return "M";
        return null;
      }

      const backendTypeStr = (raw?.predicted_star_type || "").toString();
      const letterFromBackend = pickLetterFromBackend(backendTypeStr);

      // prefer backend type when available, else temp-based
      const finalLetter = letterFromBackend || spec.type;
      const finalSpec = spectralDefs.find((d) => d.type === finalLetter) || spec;

      setPrediction({
        type: finalLetter,
        color: finalSpec.color,
        desc: [
          backendTypeStr ? backendTypeStr + "." : "",
          raw?.model_score != null ? `Model score: ${raw.model_score}` : "",
          raw?.note ? raw.note : "",
        ]
          .filter(Boolean)
          .join(" "),
        temp: `${finalSpec.tMin.toLocaleString()}–${finalSpec.tMax.toLocaleString()} K`,
        luminosity:
          raw?.estimated_log_luminosity != null
            ? Number(raw.estimated_log_luminosity).toFixed(2)
            : "—",
        example: finalSpec.example,
        lifespan: finalSpec.lifespan,
        _raw: raw,
      });
    } catch (e) {
      setPrediction({ error: "Prediction unavailable (backend not connected)." });
    }
  };

  const relLum = Math.pow(radius, 2) * Math.pow(temp / 5778, 4);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#050510] to-[#09091a] text-neutral-100 p-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-3 gap-6">
        {/* Controls */}
        <div className="space-y-6">
          <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
            <h1 className="text-3xl font-bold bg-gradient-to-r from-yellow-400 via-pink-500 to-purple-500 bg-clip-text text-transparent">
               The Light We See
            </h1>
            <p className="text-sm text-neutral-300 mt-3 leading-relaxed">
              Each dot marks a star in our galaxy.<br/>
Change the temperature and radius to set your star’s identity, comparing it with the Sun and discovering the class it belongs to.
            </p>
          </div>

          <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
            <h2 className="font-semibold text-lg mb-3">Adjust Your Star</h2>

            <label className="block text-sm">Temperature (K)</label>
            <input
              type="range"
              min="2000"
              max="40000"
              value={temp}
              onChange={(e) => setTemp(Number(e.target.value))}
              className="w-full mt-2"
            />
            <p className="text-xs text-neutral-400">{temp.toFixed(0)} K</p>

            <label className="block text-sm mt-4">Radius (R☉)</label>
            <input
              type="range"
              min="0.1"
              max="30"
              step="0.1"
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full mt-2"
            />
            <p className="text-xs text-neutral-400">{radius.toFixed(1)} × Sun’s radius</p>

            <button
              onClick={handlePredict}
              className="mt-4 w-full bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-md font-semibold"
            >
              🔮 Predict Star Type
            </button>
          </div>

          {prediction && (
            <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
              {prediction.error ? (
                <p className="text-red-400">{prediction.error}</p>
              ) : (
                <>
                  <div className="flex items-center gap-4 mb-3">
                    <div
                      style={{
                        backgroundColor: prediction.color,
                        width: 35,
                        height: 35,
                        borderRadius: "50%",
                        boxShadow: `0 0 40px ${prediction.color}`,
                      }}
                    ></div>
                    <h3 className="text-xl font-semibold">
                      {prediction.type}-Type Star
                    </h3>
                  </div>

                  <p className="text-sm text-neutral-300 leading-relaxed">
                    {prediction.desc}
                  </p>

                  <div className="text-xs text-neutral-400 mt-3 space-y-1">
                    <p>🌡️ Temperature Range: {prediction.temp}</p>
                    <p>💡 Luminosity (log₁₀ L/L☉): {prediction.luminosity}</p>
                    <p>🪐 Example: {prediction.example}</p>
                    <p>⌛ Lifespan: {prediction.lifespan}</p>
                    <p>☀️ Relative Brightness: {relLum.toFixed(2)}× the Sun</p>
                  </div>

                  {/* Spectral bar */}
                  <div className="mt-4">
                    <div className="flex justify-between mb-2 text-xs text-neutral-400">
                      {["O", "B", "A", "F", "G", "K", "M"].map((t) => (
                        <span
                          key={t}
                          className={`${
                            prediction.type === t
                              ? "text-white font-bold"
                              : "opacity-50"
                          }`}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="flex justify-between">
                      {["#99ccff", "#b3ccff", "#cce6ff", "#ffffcc", "#fff5b8", "#ffdd99", "#ff9999"].map(
                        (c, i) => (
                          <div
                            key={i}
                            style={{
                              width: "13%",
                              height: 8,
                              background: c,
                              boxShadow:
                                prediction.color === c
                                  ? `0 0 15px ${c}`
                                  : "none",
                            }}
                          ></div>
                        )
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* HR Diagram */}
        <div className="lg:col-span-2 bg-gradient-to-b from-[#0a0a1a]/90 to-[#060616]/90 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_40px_rgba(255,255,255,0.12)]">
          <h2 className="text-lg font-semibold mb-2">
            Hertzsprung–Russell Diagram
          </h2>
          <p className="text-neutral-400 text-sm mb-4">
            The HR diagram plots stars by temperature and brightness. It helps
            astronomers see how stars evolve — from blue giants to red dwarfs.
          </p>
          <canvas
            ref={canvasRef}
            style={{ width: "100%", height: 480, borderRadius: 6 }}
          />
          <p className="text-xs text-neutral-500 mt-3">
            Hotter → left; Cooler → right | Brighter → top; Dimmer → bottom
          </p>
        </div>
      </div>
      <div className="mt-12 bg-neutral-900/60 border border-neutral-800 rounded-2xl p-6 text-center hover:bg-neutral-900/80 transition">
  <h2 className="text-lg font-medium text-neutral-200 mb-2">
    Up next: <span className="text-sky-400">The Waves We Hear</span>
  </h2>
  <p className="text-sm text-neutral-400 mb-4 max-w-2xl mx-auto">
    Move beyond starlight — into ripples in spacetime where gravity itself becomes sound.
  </p>
  <a
    href="/waves"
    className="inline-block text-sm px-4 py-1.5 border border-sky-500/50 rounded-lg text-sky-300 hover:bg-sky-500/10 transition"
  >
    Continue →
  </a>
</div>

    </div>
  );
}
