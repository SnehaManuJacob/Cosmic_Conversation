import { useEffect, useMemo, useState } from "react";
import { postJSON } from "../lib/api";
import PlotlyChart from "../components/PlotlyChart";
import Toggle from "../components/Toggle";

export default function WorldsPage() {
  const [schema, setSchema] = useState(null);
  const [form, setForm] = useState({
    radius: 1,
    mass: 1,
    temperature: 290,
    // leave these blank by default so backend uses training means
    star_mass: "",
    star_radius: "",
    orbital_period: 0.1,
  });

  const [result, setResult] = useState(null);
  const [lastInput, setLastInput] = useState(null);
  const [serverFig, setServerFig] = useState(null);
  const [loadingFig, setLoadingFig] = useState(true);
  const [figErr, setFigErr] = useState(null);

  const [showCloud, setShowCloud] = useState(true);
  const [showMine, setShowMine] = useState(true);

  // ----- fetch schema -----
  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const r = await fetch("/api/worlds/schema");
        const js = await r.json();
        if (cancel) return;
        setSchema(js);
      } catch {
        /* ignore; defaults still work */
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  // ----- fetch server 3D fig -----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoadingFig(true);
        setFigErr(null);
        const res = await fetch("/api/worlds/data", { credentials: "same-origin" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        let fig = json?.figure;

        if (typeof fig === "string") {
          try {
            fig = JSON.parse(fig);
          } catch {
            throw new Error("Figure came as a string but JSON.parse failed");
          }
        }
        if (!fig || !Array.isArray(fig.data)) {
          fig = { data: [], layout: { title: "Other Worlds (no data)" } };
        }
        if (!cancelled) setServerFig(fig);
      } catch (e) {
        if (!cancelled) setFigErr(e);
      } finally {
        if (!cancelled) setLoadingFig(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ----- submit -----
  async function handlePredict(e) {
    e?.preventDefault?.();

    // Only send star_* if user typed something; else backend uses training means
    const payload = {
      radius: Number(form.radius),
      mass: Number(form.mass),
      temperature: Number(form.temperature),
      orbital_period: form.orbital_period === "" ? undefined : Number(form.orbital_period),
    };
    if (form.star_mass !== "" && form.star_mass !== null) payload.star_mass = Number(form.star_mass);
    if (form.star_radius !== "" && form.star_radius !== null) payload.star_radius = Number(form.star_radius);

    const json = await postJSON("/api/worlds/predict", payload);
    setLastInput(payload);
    setResult(json);
    document.getElementById("worlds-figure")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ----- figure composition -----
  const traces = useMemo(() => {
    const base = Array.isArray(serverFig?.data)
      ? serverFig.data.map((tr) => ({
          ...tr,
          visible: showCloud ? true : "legendonly",
          name: tr.name || "Exoplanets",
        }))
      : [];

    if (result && lastInput) {
      base.push({
        type: "scatter3d",
        mode: "markers+text",
        x: [Number(lastInput.radius)],
        y: [Number(lastInput.mass)],
        z: [Number(lastInput.temperature ?? 288)],
        text: [
          `${result.habitability_label ?? "—"} (${
            typeof result.habitability_score === "number"
              ? Math.round(result.habitability_score * 100)
              : "—"
          }%)`,
        ],
        textposition: "top center",
        textfont: { color: "#00D4FF", size: 12 },
        marker: {
          size: 8,
          symbol: "diamond",
          color: "#00D4FF",
          line: { color: "#0b0b12", width: 1.6 },
        },
        name: "Your planet",
        hovertemplate: "R: %{x:.2f} R⊕<br>M: %{y:.2f} M⊕<br>T_eq: %{z:.0f} K<br>%{text}",
        visible: showMine ? true : "legendonly",
      });
    }
    return base;
  }, [serverFig, result, lastInput, showCloud, showMine]);

  const layout = useMemo(() => {
    const base =
      serverFig?.layout ??
      {
        scene: {
          xaxis: { title: "Radius (R⊕)" },
          yaxis: { title: "Mass (M⊕)" },
          zaxis: { title: "Equilibrium Temp (K)" },
        },
        margin: { t: 20, r: 10, b: 20, l: 10 },
        title: "Other Worlds",
      };
    return {
      ...base,
      paper_bgcolor: "#0a192f",
      plot_bgcolor: "#0a192f",
      font: { color: "white" },
      margin: { t: 42, r: 10, b: 30, l: 30 },
    };
  }, [serverFig]);

  const scorePct =
    typeof result?.habitability_score === "number"
      ? Math.round(result.habitability_score * 100)
      : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#050510] to-[#09091a] text-neutral-100">
      <div className="max-w-6xl mx-auto p-6 space-y-8">
        {/* Intro card (match Waves/Stars aesthetics) */}
        <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 via-green-300 to-yellow-300 bg-clip-text text-transparent">
  The Worlds We Dream Of
</h1>
          <p className="text-sm text-neutral-300 mt-3 leading-relaxed">
            Beyond our Solar System lie thousands of exoplanets — alien worlds of blazing heat, frozen darkness, swirling storms, and quiet oceans. <br/>
            In this simulation, you can craft your own world, then see how it compares to real exoplanet discoveries. Adjust physical properties, visualize your planet in the cosmic map, and watch how our model predicts its habitability.
            Toggle visibility, rotate the 3D plot, and iterate toward a life-friendly world.
          </p>
        </div>

        {/* Main grid */}
        <div className="grid grid-cols-12 gap-6">
          {/* LEFT: design panel */}
          <div className="col-span-12 xl:col-span-4 space-y-4">
            <form
              onSubmit={handlePredict}
              className="bg-neutral-900/80 border border-white/10 rounded-2xl p-5
                         ring-1 ring-white/10 shadow-[0_0_24px_rgba(255,255,255,0.06)]"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-medium flex items-center gap-2">
                  <span className="inline-block w-4 h-4 rounded bg-indigo-500/70" /> Design your world
                </h3>
                <span className="text-xs text-neutral-500">Model-ready form</span>
              </div>

              {/* 3×2 grid — Row 1: Radius / Mass / Host Star Mass ; Row 2: Temp / Star Radius / Period */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Row 1 */}
                <Field label="Radius (R⊕)" value={form.radius} onChange={(v) => setForm((s) => ({ ...s, radius: v }))} />
                <Field label="Mass (M⊕)" value={form.mass} onChange={(v) => setForm((s) => ({ ...s, mass: v }))} />
                <Field
                  label="Host Star Mass"
                  value={form.star_mass}
                  placeholder="auto"
                  onChange={(v) => setForm((s) => ({ ...s, star_mass: v }))}
                />

                {/* Row 2 */}
                <Field
                  label="Equilibrium Temp (K)"
                  value={form.temperature}
                  onChange={(v) => setForm((s) => ({ ...s, temperature: v }))}
                />
                <Field
                  label="Host Star Radius (R☉)"
                  value={form.star_radius}
                  placeholder="auto"
                  onChange={(v) => setForm((s) => ({ ...s, star_radius: v }))}
                />
                <Field
                  label="Orbital Period (days)"
                  value={form.orbital_period}
                  onChange={(v) => setForm((s) => ({ ...s, orbital_period: v }))}
                  disabled={false}
                />
              </div>

              {/* Predict button */}
              <button
                type="submit"
                className="mt-4 w-full justify-center inline-flex items-center gap-2
                           px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold"
              >
                🔮 Predict
              </button>

              <p className="text-xs text-neutral-500 mt-3">
                Tip: leave the optional host-star fields blank to use the model’s training means.
              </p>
            </form>

            {/* quick stats */}
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Assessment" value={result?.habitability_label || "—"} />
              <Stat
                label="Habitability Score"
                value={scorePct != null ? `${scorePct}%` : "—"}
                tone={scorePct == null ? "neutral" : scorePct > 70 ? "success" : scorePct > 40 ? "warning" : "danger"}
                strong={scorePct != null}
              />
              <Stat
                label="Relative Temperature"
                value={
                  typeof result?.relative_temperature === "number"
                    ? `${result.relative_temperature} × Earth`
                    : "—"
                }
              />
              <Stat
                label="Your Input"
                value={
                  lastInput
                    ? `R ${lastInput.radius} R⊕ · M ${lastInput.mass} M⊕ · T ${lastInput.temperature ?? 288} K`
                    : "—"
                }
              />
            </div>
          </div>

          {/* RIGHT: chart + summary */}
          <div className="col-span-12 xl:col-span-8 space-y-4">
            <div
              id="worlds-figure"
              className="bg-gradient-to-b from-[#0a0a1a]/90 to-[#060616]/90 rounded-2xl p-3
                         border border-white/10 ring-2 ring-indigo-500/25 shadow-[0_0_28px_rgba(99,102,241,0.25)]"
            >
              <div className="flex items-center justify-between px-1 pb-2">
                <div className="text-sm text-neutral-300">Exoplanet Cloud & Your Planet</div>
                <div className="flex items-center gap-3">
                  <Toggle label="Exoplanets" checked={showCloud} onChange={setShowCloud} />
                  <Toggle label="My planet" checked={showMine} onChange={setShowMine} />
                </div>
              </div>

              <div className="h-[520px]">
                {loadingFig && <div className="text-sm text-neutral-400 p-4">Loading chart…</div>}
                {figErr && (
                  <div className="text-sm text-red-400 p-4">
                    Failed to load worlds figure: {String(figErr.message || figErr)}
                  </div>
                )}
                {!loadingFig && !figErr && (
                  <PlotlyChart
                    key={JSON.stringify({
                      n: Array.isArray(serverFig?.data) ? serverFig.data.length : 0,
                      t: serverFig?.data?.[0]?.type ?? "none",
                    })}
                    data={Array.isArray(traces) ? traces : []}
                    layout={layout}
                    config={{ responsive: true, displaylogo: false }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-width parameter explainer */}
        <div className="bg-neutral-900/60 rounded-2xl border border-white/10 p-5 ring-1 ring-white/10 shadow-[0_0_24px_rgba(255,255,255,0.06)]">
          <h3 className="font-medium">Six knobs that shape a world</h3>
          <div className="mt-2 grid md:grid-cols-2 gap-6 text-sm text-neutral-300">
            <div>
              <p className="text-neutral-400">Radius (R⊕)</p>
              <p>Planet size vs Earth. Affects surface gravity & atmosphere retention.</p>
            </div>
            <div>
              <p className="text-neutral-400">Mass (M⊕)</p>
              <p>Bulk mass. With radius, hints at composition (rocky vs gaseous).</p>
            </div>
            <div>
              <p className="text-neutral-400">Equilibrium Temp (K)</p>
              <p>Temperature from star’s light—key for potential liquid water.</p>
            </div>
            <div>
              <p className="text-neutral-400">Host Star Mass (M☉)</p>
              <p>Controls luminosity & lifetime; leave blank = model’s mean value.</p>
            </div>
            <div>
              <p className="text-neutral-400">Host Star Radius (R☉)</p>
              <p>Impacts brightness & transit signal; leave blank = model’s mean value.</p>
            </div>
            <div>
              <p className="text-neutral-400">Orbital Period (days)</p>
              <p>Distance indicator (Kepler’s laws); higher period = farther orbit.</p>
            </div>
          </div>
        </div>
        <div className="mt-12 bg-neutral-900/60 border border-neutral-800 rounded-2xl p-6 text-center hover:bg-neutral-900/80 transition">
  <h2 className="text-lg font-medium text-neutral-200 mb-2">
    🌠 The Conversation Continues
  </h2>
  <p className="text-sm text-neutral-400 mb-4 max-w-2xl mx-auto">
    From the light of distant stars to the ripples of merging black holes — and now the worlds we imagine —  
    our cosmic story has only just begun.
  </p>
  <a
    href="/stars"
    className="inline-block text-sm px-4 py-1.5 border border-indigo-500/50 rounded-lg text-indigo-300 hover:bg-indigo-500/10 transition"
  >
    Begin Again →
  </a>
</div>

      </div>
      
    </div>
  );
}

/* ----- tiny local components ----- */
function Field({ label, value, onChange, placeholder }) {
  return (
    <label className="block">
      <span className="block text-sm text-neutral-300 mb-1">{label}</span>
      <input
        type="number"
        className="w-full rounded-lg bg-neutral-900 border border-white/10 px-3 py-2
                   focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      />
    </label>
  );
}

function Stat({ label, value, tone = "neutral", strong = false }) {
  let ring = "ring-1 ring-white/10 shadow-[0_0_24px_rgba(255,255,255,0.06)]";
  if (strong) {
    if (tone === "success") ring = "ring-2 ring-emerald-500/40 shadow-[0_0_28px_rgba(16,185,129,0.25)]";
    if (tone === "danger") ring = "ring-2 ring-rose-500/40 shadow-[0_0_28px_rgba(244,63,94,0.25)]";
    if (tone === "warning") ring = "ring-2 ring-amber-500/35 shadow-[0_0_24px_rgba(245,158,11,0.22)]";
  }
  return (
    <div className={`bg-neutral-900/80 border border-white/10 rounded-xl p-4 ${ring}`}>
      <p className="text-xs text-neutral-400">{label}</p>
      <p className="text-base mt-1">{value}</p>
    </div>
  );
}
