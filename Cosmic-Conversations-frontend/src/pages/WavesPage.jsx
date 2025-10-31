import React, { useEffect, useMemo, useState } from "react";
import PlotlyChart from "../components/PlotlyChart";

/* ---------- PCA controls ---------- */
const PCA_ALLOWLIST = [
  "chirp_mass_source",
  "snr",
  "chi_eff",
  "redshift",
  "luminosity_distance",
  "total_mass_source",
  "p_astro",
  "mass_1_source",
  "mass_2_source",
];
const PCA_MAX_FEATURES = 6;

/* ---------- Utils ---------- */
function niceNumber(x, def = 0) {
  const n = Number(x);
  return Number.isFinite(n) ? n : def;
}
function toPlotlyFig(resp) {
  let fig = resp?.figure ?? resp;
  if (typeof fig === "string") {
    try { fig = JSON.parse(fig); } catch { fig = null; }
  }
  if (!fig || !Array.isArray(fig.data)) return null;
  return fig;
}

/* ============================================================
   Waves Page
   ============================================================ */
export default function WavesPage() {
  /* ======================== DATA (table) ======================== */
  const [tableInfo, setTableInfo] = useState(null);
  const cols = tableInfo?.cols || [];
  const preview = tableInfo?.ok ? tableInfo.preview || [] : [];

  useEffect(() => {
    (async () => {
      try {
        const t = await fetch("/api/waves/table", { credentials: "same-origin" }).then(r => r.json());
        setTableInfo(t);
      } catch { setTableInfo(null); }
    })();
  }, []);

  /* ======================== KEYS ======================== */
  const nameKey = useMemo(() => cols.find(c =>
    c.toLowerCase().includes("name") ||
    c.toLowerCase().includes("event") ||
    c.toLowerCase().includes("short")
  ), [cols]);
  const catKey = useMemo(() => cols.find(c => c.toLowerCase() === "catalog") || null, [cols]);
  const verKey = useMemo(() => cols.find(c => c.toLowerCase() === "version") || null, [cols]);
  const farKey = useMemo(() => cols.find(c => c.toLowerCase().includes("far")) || null, [cols]);
  const chirpKey = useMemo(() =>
    cols.find(c => c.toLowerCase().includes("chirp_mass_source")) ||
    cols.find(c => c.toLowerCase().includes("chirp_mass")) || null, [cols]);
  const redshiftKey = useMemo(() => cols.find(c => c.toLowerCase() === "redshift") || null, [cols]);
  const snrKey = useMemo(() => {
    const cands = ["snr", "network_matched_filter_snr", "network_snr"];
    return cols.find(c => cands.includes(c)) || cands.find(c => cols.includes(c)) || null;
  }, [cols]);

  /* ======================== EXPLORE OPTIONS ======================== */
  const catOpts = useMemo(() => {
    if (!catKey) return [];
    const set = new Set(preview.map(r => r[catKey]).filter(Boolean));
    return Array.from(set).sort();
  }, [preview, catKey]);

  const verOpts = useMemo(() => {
    if (!verKey) return [];
    const set = new Set(preview.map(r => r[verKey]).filter(Boolean));
    return Array.from(set).sort();
  }, [preview, verKey]);

  const farRange = useMemo(() => {
    if (!farKey) return { min: 1e-9, max: 1e-3, median: 1e-6 };
    const vals = preview.map(r => niceNumber(r[farKey], NaN))
      .filter(Number.isFinite).sort((a,b)=>a-b);
    if (!vals.length) return { min: 1e-9, max: 1e-3, median: 1e-6 };
    return { min: Math.max(vals[0], 1e-12), max: vals.at(-1), median: vals[Math.floor(vals.length/2)] };
  }, [preview, farKey]);

  const chirpRange = useMemo(() => {
    if (!chirpKey) return { min: 0, max: 100, q10: 10, q90: 60 };
    const vals = preview.map(r => niceNumber(r[chirpKey], NaN))
      .filter(Number.isFinite).sort((a,b)=>a-b);
    if (!vals.length) return { min: 0, max: 100, q10: 10, q90: 60 };
    const q = p => vals[Math.floor((vals.length - 1) * p)];
    return { min: vals[0], max: vals.at(-1), q10: q(0.1), q90: q(0.9) };
  }, [preview, chirpKey]);

  const redshiftRange = useMemo(() => {
    if (!redshiftKey) return { min: 0, max: 1, q10: 0.05, q90: 0.5 };
    const vals = preview.map(r => niceNumber(r[redshiftKey], NaN))
      .filter(Number.isFinite).sort((a,b)=>a-b);
    if (!vals.length) return { min: 0, max: 1, q10: 0.05, q90: 0.5 };
    const q = p => vals[Math.floor((vals.length - 1) * p)];
    return { min: vals[0], max: vals.at(-1), q10: q(0.1), q90: q(0.9) };
  }, [preview, redshiftKey]);

  /* ======================== EXPLORE STATE ======================== */
  const [fCatalog, setFCatalog] = useState("");
  const [fVersion, setFVersion] = useState("");
  const [farLog, setFarLog] = useState(() => Math.log10(1e-6)); // log slider
  useEffect(() => { setFarLog(Math.log10(Math.max(farRange.median || 1e-12, 1e-12))); },
    [farRange.median]);
  const farThreshold = Math.pow(10, farLog);

  const [fChirp, setFChirp] = useState([chirpRange.q10, chirpRange.q90]);
  const [fZ, setFZ] = useState([redshiftRange.q10, redshiftRange.q90]);
  useEffect(() => {
    setFChirp([chirpRange.q10, chirpRange.q90]);
    setFZ([redshiftRange.q10, redshiftRange.q90]);
  }, [chirpRange.q10, chirpRange.q90, redshiftRange.q10, redshiftRange.q90]);

  const [colorBy, setColorBy] = useState("none"); // "none" | "catalog"
  const [filtersOpen, setFiltersOpen] = useState(true);

  const applyViewAll = () => {
    setFCatalog(""); setFVersion("");
    setFarLog(Math.log10(Math.max(farRange.max || 1e-12, 1e-12)));
    setFChirp([chirpRange.min, chirpRange.max]);
    setFZ([redshiftRange.min, redshiftRange.max]);
  };
  const applyDefaults = () => {
    setFCatalog(""); setFVersion("");
    setFarLog(Math.log10(Math.max(farRange.median || 1e-12, 1e-12)));
    setFChirp([chirpRange.q10, chirpRange.q90]);
    setFZ([redshiftRange.q10, redshiftRange.q90]);
  };

  /* ======================== EXPLORE DATA & FIGURE ======================== */
  const filtered = useMemo(() => {
    if (!preview.length) return [];
    return preview.filter((r) => {
      if (fCatalog && r[catKey] !== fCatalog) return false;
      if (fVersion && r[verKey] !== fVersion) return false;
      const farV = niceNumber(r[farKey], Infinity);
      if (Number.isFinite(farV) && farV > farThreshold) return false;
      const cm = niceNumber(r[chirpKey], NaN);
      if (Number.isFinite(cm) && (cm < fChirp[0] || cm > fChirp[1])) return false;
      const z = niceNumber(r[redshiftKey], NaN);
      if (Number.isFinite(z) && (z < fZ[0] || z > fZ[1])) return false;
      return true;
    });
  }, [preview, fCatalog, fVersion, farThreshold, fChirp, fZ, catKey, verKey, farKey, chirpKey, redshiftKey]);

  const exploreFig = useMemo(() => {
    if (!filtered.length || !chirpKey || !redshiftKey) {
      return { data: [], layout: { title: "No data loaded.", template: "plotly_dark" } };
    }
    const x = filtered.map(r => niceNumber(r[redshiftKey], NaN));
    const y = filtered.map(r => niceNumber(r[chirpKey], NaN));
    const size = snrKey ? filtered.map(r => niceNumber(r[snrKey], 6)) : [];
    const text = nameKey ? filtered.map(r => r[nameKey]) : [];

    const mkTrace = (idxs, name) => ({
      x: idxs.map(i => x[i]),
      y: idxs.map(i => y[i]),
      text: idxs.map(i => text[i]),
      type: "scatter",
      mode: "markers",
      marker: {
        size: idxs.map(i => size[i] || 8),
        opacity: 0.9,
        sizemode: size.length ? "diameter" : undefined,
        line: { width: 0.5, color: "rgba(255,255,255,0.2)" },
      },
      name,
      hovertemplate:
        "z (redshift): %{x:.3f}<br>" +
        "chirp mass: %{y:.2f} M☉<br>" +
        (snrKey ? "SNR (size): %{marker.size:.1f}<br>" : "") +
        "%{text}<extra></extra>",
    });

    let data = [];
    if (colorBy === "catalog" && catKey) {
      const byCat = new Map();
      filtered.forEach((r, i) => {
        const k = r[catKey] || "unknown";
        if (!byCat.has(k)) byCat.set(k, []);
        byCat.get(k).push(i);
      });
      data = [...byCat.entries()].map(([k, idx]) => mkTrace(idx, k));
    } else {
      data = [mkTrace([...x.keys()], "events")];
    }

    return {
      data,
      layout: {
        title: "Chirp Mass vs Redshift",
        xaxis: { title: "Redshift (z)", gridcolor: "rgba(255,255,255,0.06)" },
        yaxis: { title: "Chirp Mass (M☉)", gridcolor: "rgba(255,255,255,0.06)" },
        template: "plotly_dark",
        paper_bgcolor: "#0a192f",
        plot_bgcolor: "#0a192f",
        font: { color: "white" },
        margin: { t: 40, r: 10, b: 50, l: 60 },
        legend: { orientation: "h", y: 1.12, x: 0 },
        dragmode: "lasso",
      },
      _snrLegend: size.length > 0 ? [10, 20, 30] : [],
    };
  }, [filtered, nameKey, chirpKey, redshiftKey, snrKey, colorBy, catKey]);

  const totalCount = preview.length;
  const shownCount = filtered.length;

  const [eventDetails, setEventDetails] = useState("Click a point to see details.");
  const [eventCard, setEventCard] = useState(null);
  const [selectionStat, setSelectionStat] = useState(null);

  /* ======================== PCA (Patterns) ======================== */
  const [pcaFig, setPcaFig] = useState(null);
  const [loadingPCA, setLoadingPCA] = useState(true);
  const [pcaBusy, setPcaBusy] = useState(false);
  const [pcaMsg, setPcaMsg] = useState("");
  const [pcaErr, setPcaErr] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        setLoadingPCA(true);
        const d = await fetch("/api/waves/data", { credentials: "same-origin" }).then(r => r.json());
        const fig = toPlotlyFig(d);
        if (!fig) throw new Error("Invalid PCA figure");
        setPcaFig({
          data: fig.data,
          layout: {
            ...(fig.layout || {}),
            template: "plotly_dark",
            paper_bgcolor: "#0a192f",
            plot_bgcolor: "#0a192f",
            font: { color: "white" },
            margin: { t: 40, r: 10, b: 50, l: 60 },
          },
        });
        setPcaErr(null);
        setPcaMsg("Default PCA loaded.");
      } catch (e) {
        setPcaErr(String(e));
        setPcaFig({ data: [], layout: { title: "PCA unavailable", template: "plotly_dark" } });
        setPcaMsg("Could not load default PCA.");
      } finally {
        setLoadingPCA(false);
      }
    })();
  }, []);

  const numericCandidates = useMemo(() => {
    const present = new Set((cols || []).map(String));
    return PCA_ALLOWLIST.filter((c) => present.has(c));
  }, [cols]);

  const [pcaFeatures, setPcaFeatures] = useState([]);
  useEffect(() => {
    if (!pcaFeatures.length && numericCandidates.length) {
      setPcaFeatures(numericCandidates.slice(0, Math.min(4, PCA_MAX_FEATURES)));
    }
  }, [numericCandidates, pcaFeatures.length]);

  // format helpers
const fmt = (v, d = 2) =>
  v == null || v === "" || Number.isNaN(Number(v)) ? "—" : Number(v).toFixed(d);
const fmtExp = (v, d = 1) =>
  v == null || v === "" || Number.isNaN(Number(v)) ? "—" : Number(v).toExponential(d)

  async function recomputePCA() {
    if (pcaFeatures.length < 2) { setPcaMsg("Pick at least 2 features."); return; }
    setPcaBusy(true); setPcaMsg("Recomputing…");
    try {
      const resp = await fetch("/api/waves/pca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ features: pcaFeatures }),
      }).then(r => r.json());
      const fig = toPlotlyFig(resp);
      if (!fig) throw new Error("Invalid PCA figure");
      setPcaFig({
        data: fig.data ?? [],
        layout: {
          ...(fig.layout ?? {}),
          template: "plotly_dark",
          paper_bgcolor: "#0a192f",
          plot_bgcolor: "#0a192f",
          font: { color: "white" },
          margin: { t: 40, r: 10, b: 50, l: 60 },
        },
      });
      setPcaErr(null); setPcaMsg("OK");
    } catch (e) {
      setPcaErr(String(e)); setPcaMsg("Backend PCA endpoint not available; showing last figure.");
    } finally { setPcaBusy(false); }
  }

  /* ======================== PREDICT (Dynamic schema) ======================== */
  const [schemaFields, setSchemaFields] = useState([]);      // fields from /schema
  const [predictVals, setPredictVals] = useState({});        // key -> value
  const [pred, setPred] = useState(null);
  const [predFig, setPredFig] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const s = await fetch("/api/waves/schema", { credentials: "same-origin" }).then(r => r.json());
        const fs = Array.isArray(s?.fields) ? s.fields : [];
        setSchemaFields(fs);
        const init = {}; fs.forEach(f => { init[f.key] = f.default ?? 0; });
        setPredictVals(init);
      } catch {
        // minimal fallback
        const fs = [
          { key: "chirp_mass", label: "Chirp Mass (M☉)", min: 1, max: 100, step: 0.1, default: 30 },
          { key: "mass_ratio", label: "Mass Ratio (q)", min: 0.1, max: 1.0, step: 0.01, default: 0.8 },
          { key: "snr", label: "Network SNR", min: 5, max: 100, step: 1, default: 20 },
        ];
        setSchemaFields(fs);
        const init = {}; fs.forEach(f => { init[f.key] = f.default; }); setPredictVals(init);
      }
    })();
  }, []);

  function synthChirpUsing(p) {
    const chirp = Number(p.chirp_mass ?? 30);
    const snr = Number(p.snr ?? 20);
    const dur = 2.0, n = 800;
    const t = Array.from({ length: n }, (_, i) => (i / (n - 1)) * dur);
    const f0 = 20, f1 = Math.min(350, 20 + 6 * snr + 2 * chirp);
    const amp = Math.min(1, 0.12 + snr / 120);
    let phase = 0; const y = [];
    for (let i = 0; i < n; i++) {
      const tt = t[i] / dur;
      const f = f0 + (f1 - f0) * tt * tt;
      phase += (2 * Math.PI * f) * (dur / n);
      const env = Math.pow(tt, 2);
      y.push(amp * env * Math.sin(phase));
    }
    return { t, y };
  }

  async function doPredict() {
    const json = await fetch("/api/waves/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(predictVals),
    }).then(r => r.json());
    setPred(json);

    const wf = synthChirpUsing(predictVals);
    setPredFig({
      data: [{
        x: wf.t, y: wf.y,
        type: "scatter", mode: "lines",
        line: { width: 1.6 },
        hovertemplate: "t: %{x:.2f}s<br>h(t): %{y:.3f}<extra></extra>",
        name: "h(t) (illustrative)",
      }],
      layout: {
        title: "Synthetic GW Chirp (time domain)",
        xaxis: { title: "Time (s)" },
        yaxis: { title: "Strain (a.u.)" },
        template: "plotly_dark",
        paper_bgcolor: "#0a192f",
        plot_bgcolor: "#0a192f",
        font: { color: "white" },
        margin: { t: 32, r: 10, b: 40, l: 50 },
      },
    });
  }

  /* ======================== UI ======================== */
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#050510] to-[#09091a] text-neutral-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* --- Intro --- */}
        <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <h1
  className="text-3xl font-bold bg-clip-text text-transparent"
  style={{
    backgroundImage: "linear-gradient(to right, #9333ea, #0ea5e9, #38bdf8)",
  }}
>
  The Waves We Hear
</h1>
          <p className="text-sm text-neutral-300 mt-3 leading-relaxed">
            <b>Gravitational waves</b> are ripples in spacetime produced when massive objects like black holes or neutron stars spiral together and merge. While detectors are constantly flooded with background noise from the Earth and the cosmos, true gravitational waves stand out because their signals follow precise, predictable patterns — a rising “chirp” in frequency and amplitude that matches Einstein’s equations. This signature shape is what makes a real gravitational wave distinct and far more meaningful than random noise.
          </p>
        </div>

        {/* --- Explore --- */}
        <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="font-semibold text-lg">Explore Real Detections</h2>
              <p className="text-xs text-neutral-400">Dots are events by <b>redshift</b> (x) and <b>chirp mass</b> (y); bubble size hints at SNR.</p>
            </div>
            <span className="text-xs text-neutral-400">Showing <b>{shownCount}</b>/<b>{totalCount}</b></span>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <button
              className="md:hidden text-xs px-2 py-1 rounded bg-neutral-800 border border-white/10"
              onClick={() => setFiltersOpen(v=>!v)}
            >
              {filtersOpen ? "Hide Filters ▴" : "Show Filters ▾"}
            </button>
            <div className="hidden md:flex items-center gap-2 ml-auto">
              <label className="text-xs text-neutral-400">Color</label>
              <select
                className="bg-neutral-800 border border-white/10 rounded-md px-2 py-1 text-xs"
                value={colorBy}
                onChange={e=>setColorBy(e.target.value)}
              >
                <option value="none">Single</option>
                <option value="catalog" disabled={!catKey}>By catalog</option>
              </select>

              <button onClick={applyViewAll} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded-md text-xs">View All</button>
              <button onClick={applyDefaults} className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-md text-xs">Defaults</button>
            </div>
          </div>

          {filtersOpen && (
            <div className="grid md:grid-cols-6 gap-3 mt-3">
              <select className="bg-neutral-800 border border-white/10 rounded-md px-2 py-1 text-sm"
                value={fCatalog} onChange={e => setFCatalog(e.target.value)}>
                <option value="">All Catalogs</option>
                {catOpts.map(v => <option key={v} value={v}>{v}</option>)}
              </select>

              <select className="bg-neutral-800 border border-white/10 rounded-md px-2 py-1 text-sm"
                value={fVersion} onChange={e => setFVersion(e.target.value)}>
                <option value="">All Versions</option>
                {verOpts.map(v => <option key={v} value={v}>{v}</option>)}
              </select>

              <div className="col-span-2 flex items-center gap-2">
                <label className="text-xs whitespace-nowrap">FAR ≤ (log₁₀)</label>
                <input
                  type="range"
                  min={Math.log10(Math.max(farRange.min || 1e-12, 1e-12))}
                  max={Math.log10(Math.max(farRange.max || 1e-12, 1e-12))}
                  step={0.05}
                  value={farLog}
                  onChange={e=>setFarLog(Number(e.target.value))}
                  className="w-full"
                />
                <input
                  className="w-24 bg-neutral-800 border border-white/10 rounded px-2 py-1 text-xs"
                  value={Math.pow(10, farLog).toExponential(0)}
                  onChange={(e)=>{
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) setFarLog(Math.log10(Math.max(v, 1e-12)));
                  }}
                />
              </div>

              <div className="col-span-2 flex items-center gap-2">
                <label className="text-xs whitespace-nowrap">Chirp mass (M☉) range</label>
                <input type="range" min={chirpRange.min} max={chirpRange.max} step={1}
                       value={fChirp[0]} onChange={e=>setFChirp([Number(e.target.value), fChirp[1]])} className="w-full" />
                <input type="range" min={chirpRange.min} max={chirpRange.max} step={1}
                       value={fChirp[1]} onChange={e=>setFChirp([fChirp[0], Number(e.target.value)])} className="w-full" />
              </div>

              <div className="col-span-2 flex items-center gap-2">
                <label className="text-xs whitespace-nowrap">Redshift (z) range</label>
                <input type="range" min={redshiftRange.min} max={redshiftRange.max} step={0.01}
                       value={fZ[0]} onChange={e=>setFZ([Number(e.target.value), fZ[1]])} className="w-full" />
                <input type="range" min={redshiftRange.min} max={redshiftRange.max} step={0.01}
                       value={fZ[1]} onChange={e=>setFZ([fZ[0], Number(e.target.value)])} className="w-full" />
              </div>
            </div>
          )}

          <div className="mt-4 bg-gradient-to-b from-[#0a0a1a]/90 to-[#060616]/90 rounded-xl p-2 border border-white/10 ring-1 ring-white/10">
            <div className="h-[420px]">
              <PlotlyChart
                data={exploreFig.data}
                layout={exploreFig.layout}
                config={{ displaylogo: false }}
                onClick={(ev) => {
                  try {
                    const p = ev?.points?.[0];
                    const nm = p?.text;
                    if (!nm || !nameKey) return setEventDetails("Event details unavailable.");
                    const row = filtered.find((r) => r[nameKey] === nm);
                    if (!row) return setEventDetails("Event details unavailable.");
                    setEventDetails(
                      [
                        `Name: ${row[nameKey] ?? "N/A"}`,
                        `Catalog: ${catKey ? row[catKey] : "N/A"}`,
                        `Version: ${verKey ? row[verKey] : "N/A"}`,
                        `FAR: ${farKey ? row[farKey] : "N/A"}`,
                        `Chirp Mass: ${chirpKey ? row[chirpKey] : "N/A"} M☉`,
                        `Redshift: ${redshiftKey ? row[redshiftKey] : "N/A"}`,
                        `SNR: ${snrKey ? row[snrKey] : "N/A"}`,
                      ].join("\n")
                    );
                    setEventCard({
                      name: row[nameKey],
                      cat: catKey ? row[catKey] : null,
                      ver: verKey ? row[verKey] : null,
                      far: farKey ? row[farKey] : null,
                      cm: chirpKey ? row[chirpKey] : null,
                      z: redshiftKey ? row[redshiftKey] : null,
                      snr: snrKey ? row[snrKey] : null,
                    });
                  } catch {
                    setEventDetails("Event details unavailable.");
                  }
                }}
                onSelected={(ev) => {
                  const idxs = ev?.points?.map(p => p.pointIndex) || [];
                  const vals = idxs.map(i => filtered[i]).filter(Boolean);
                  if (!vals.length) return setSelectionStat(null);
                  const cms = vals.map(r => niceNumber(r[chirpKey], NaN)).filter(Number.isFinite).sort((a,b)=>a-b);
                  const med = cms[Math.floor(cms.length/2)];
                  setSelectionStat({ n: vals.length, medianChirp: med });
                }}
              />
            </div>

            {exploreFig._snrLegend?.length ? (
              <div className="flex items-center gap-3 px-2 pt-2 text-xs text-neutral-400">
                <span>SNR size:</span>
                {exploreFig._snrLegend.map((v)=>(
                  <div key={v} className="flex items-center gap-1">
                    <span className="inline-block rounded-full bg-neutral-300/70" style={{width:v/2, height:v/2}} />
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {selectionStat && (
              <div className="px-2 pt-2 text-xs text-neutral-400">
                Selected: <b>{selectionStat.n}</b> events • median chirp mass: <b>{selectionStat.medianChirp.toFixed(1)} M☉</b>
              </div>
            )}

            {/* Event details card */}
<div className="mt-3 bg-neutral-950/60 rounded-xl p-4 border border-white/10">
  {!eventCard ? (
    <p className="text-sm text-neutral-400">Click a point to see event details.</p>
  ) : (
    <>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{eventCard.name || "Event"}</h3>
        {/* tiny pills */}
        <div className="flex items-center gap-2">
          {eventCard.cat && (
            <span className="text-[11px] px-2 py-1 rounded-full bg-neutral-800/80 border border-white/10">
              {eventCard.cat}
            </span>
          )}
          {eventCard.ver != null && (
            <span className="text-[11px] px-2 py-1 rounded-full bg-neutral-800/80 border border-white/10">
              v{eventCard.ver}
            </span>
          )}
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 md:grid-cols-3 gap-2 text-neutral-300">
        <div>
          Catalog: <span className="text-neutral-100">{eventCard.cat ?? "—"}</span>
        </div>
        <div>
          Version: <span className="text-neutral-100">{eventCard.ver ?? "—"}</span>
        </div>
        <div title="False Alarm Rate (events per second)">
          FAR: <span className="text-neutral-100">{fmtExp(eventCard.far, 1)} s⁻¹</span>
        </div>
        <div title="Chirp mass (solar masses)">
          Chirp Mass: <span className="text-neutral-100">{fmt(eventCard.cm, 1)} M☉</span>
        </div>
        <div>
          Redshift: <span className="text-neutral-100">{fmt(eventCard.z, 3)}</span>
        </div>
        <div>
          SNR: <span className="text-neutral-100">{fmt(eventCard.snr, 1)}</span>
        </div>
      </div>

      {/* subtle divider + mini legend */}
      <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-neutral-500">
        FAR is shown in scientific notation; lower is better. SNR (bubble size) hints at signal strength.
      </div>
    </>
  )}
</div>


          
          </div>
        </div>

        {/* --- Patterns (PCA) with checklist above graph --- */}
        <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold">Patterns in the Data</h2>
            <p className="text-xs text-neutral-400">
              Choose features, then recompute PCA to see clusters and outliers.
            </p>
          </div>

          <div className="bg-neutral-950/60 rounded-xl p-4 mb-4 border border-white/10">
            <p className="text-xs text-neutral-400 mb-2">Pick 2+ numeric features (max {PCA_MAX_FEATURES}):</p>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-44 overflow-auto pr-1">
              {numericCandidates.map((c) => {
                const checked = pcaFeatures.includes(c);
                const atLimit = !checked && pcaFeatures.length >= PCA_MAX_FEATURES;
                return (
                  <label key={c} className={`flex items-center gap-2 text-sm ${atLimit ? "opacity-50" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={atLimit}
                      onChange={(e) => {
                        setPcaFeatures((prev) =>
                          e.target.checked
                            ? [...prev, c].slice(0, PCA_MAX_FEATURES)
                            : prev.filter((x) => x !== c)
                        );
                      }}
                    />
                    <span>{c}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-neutral-500">
                {pcaFeatures.length}/{PCA_MAX_FEATURES} selected
              </span>
              <button
                onClick={recomputePCA}
                disabled={pcaBusy || pcaFeatures.length < 2}
                className={`px-3 py-2 rounded-md text-white text-sm ${
                  pcaBusy || pcaFeatures.length < 2
                    ? "bg-indigo-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-500"
                }`}
                title="Recompute PCA with selected features"
              >
                🔁 Recompute PCA
              </button>
            </div>

            <p className="text-xs mt-2 text-neutral-500">
              {pcaMsg || (loadingPCA ? "Loading default PCA…" : pcaErr ? `Failed: ${pcaErr}` : "Ready.")}
            </p>
          </div>

          <div className="bg-gradient-to-b from-[#0a0a1a]/90 to-[#060616]/90 rounded-xl p-2 border border-white/10 ring-1 ring-white/10">
            <div className="h-[420px]">
              {loadingPCA ? (
                <div className="text-sm text-neutral-400 p-3">Loading PCA…</div>
              ) : pcaErr ? (
                <div className="text-sm text-red-400 p-3">Failed to load PCA: {pcaErr}</div>
              ) : (
                <PlotlyChart data={pcaFig?.data || []} layout={pcaFig?.layout || {}} />
              )}
            </div>
          </div>
        </div>

        {/* --- Predict (dynamic schema) --- */}
        <div className="bg-neutral-900/80 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <div className="flex flex-col gap-1">
            <h2 className="font-semibold text-lg">Predict a Wave</h2>
            <p className="text-xs text-neutral-400">
              Sliders below are generated from the model’s expected features. Submit to estimate <b>confidence</b> and <b>distance</b>,
              plus see an illustrative time-domain chirp.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-4 mt-3">
            <div className="bg-neutral-950/60 rounded-xl p-4 border border-white/10">
              {schemaFields.length === 0 ? (
                <p className="text-sm text-neutral-400">Loading inputs…</p>
              ) : (
                schemaFields.map(f => (
                  <div key={f.key} className="mb-4">
                    <label className="block text-sm">{f.label || f.key}</label>
                    <input
                      type="range"
                      min={f.min ?? 0}
                      max={f.max ?? 100}
                      step={f.step ?? 0.1}
                      value={predictVals[f.key] ?? f.default ?? 0}
                      onChange={e => setPredictVals(p => ({ ...p, [f.key]: Number(e.target.value) }))}
                      className="w-full mt-2"
                    />
                    <div className="text-xs text-neutral-400">
                      {String(predictVals[f.key] ?? f.default ?? 0)}
                    </div>
                    {f.help ? <div className="text-[11px] text-neutral-500 mt-1">{f.help}</div> : null}
                  </div>
                ))
              )}

              <button onClick={doPredict}
                className="mt-1 w-full bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-md font-semibold">
                🎧 Predict
              </button>
            </div>

            {/* Single visualization + bold confidence */}
            <div className="md:col-span-2 bg-neutral-950/60 rounded-xl p-4 border border-white/10">
              {pred ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-neutral-400">Model status:</span>
                      <span className="text-xs px-2 py-1 rounded bg-emerald-900/40 border border-emerald-500/30 text-emerald-200">
                        {pred.note || "OK"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-[11px] text-neutral-400">Detection Confidence</div>
                        <div className="text-2xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
                          {(pred.confidence_probability * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div className="w-28 h-2 rounded-full bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-400 to-blue-500"
                          style={{ width: `${Math.min(100, Math.max(0, pred.confidence_probability * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-1 text-xs text-neutral-400">
                    Predicted Distance: <span className="text-neutral-100">{pred.predicted_luminosity_distance} Mpc</span>
                  </div>

                  <div className="h-[280px] mt-3">
                    <PlotlyChart data={predFig?.data || []} layout={predFig?.layout || {}} />
                  </div>

                  <div className="mt-2 text-[11px] text-neutral-500">
                    The “chirp” grows in frequency and amplitude as the binary approaches merger. This is illustrative.
                  </div>
                </>
              ) : (
                <p className="text-sm text-neutral-400">
                  Adjust sliders and click <b>Predict</b> to see the example chirp and estimates.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* --- Closing note --- */}
        <div className="bg-neutral-900/60 p-6 rounded-2xl border border-white/10 ring-1 ring-white/10 shadow-[0_0_30px_rgba(255,255,255,0.12)]">
          <p className="text-sm text-neutral-300">
            Each point is a ripple we’ve learned to hear. As catalogs grow, the universe’s quiet becomes a choir.
          </p>
        </div>
      </div>
      <div className="mt-12 bg-neutral-900/60 border border-neutral-800 rounded-2xl p-6 text-center hover:bg-neutral-900/80 transition">
  <h2 className="text-lg font-medium text-neutral-200 mb-2">
    Coming next: <span className="text-emerald-400">The Worlds We Dream Of</span>
  </h2>
  <p className="text-sm text-neutral-400 mb-4 max-w-2xl mx-auto">
    From ripples in spacetime to planets that might cradle life — step into the search for new worlds.
  </p>
  <a
    href="/worlds"
    className="inline-block text-sm px-4 py-1.5 border border-emerald-500/50 rounded-lg text-emerald-300 hover:bg-emerald-500/10 transition"
  >
    Continue →
  </a>
</div>

    </div>
  );
}

