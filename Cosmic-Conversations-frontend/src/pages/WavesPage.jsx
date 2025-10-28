import { useEffect, useMemo, useState } from "react";
import PlotlyChart from "../components/PlotlyChart";
import PageIntro from "../components/PageIntro";
import ResultCard from "../components/ResultCard";
import { Select, Slider } from "../components/Field";
import useFetch from "../hooks/useFetch";
import { postJSON } from "../lib/api";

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
]; // only those present will be shown

const PCA_MAX_FEATURES = 6;

/* ---------- Utils ---------- */
function niceNumber(x, def = 0) {
  const n = Number(x);
  return Number.isFinite(n) ? n : def;
}

/** derive chirp mass and mass ratio from m1 >= m2 (M☉) */
function deriveFromMasses(m1, m2) {
  const a = Math.max(m1, m2);
  const b = Math.min(m1, m2);
  const q = b / (a || 1); // <= 1
  const chirp = Math.pow(a * b, 3 / 5) / Math.pow(a + b || 1, 1 / 5);
  return { chirp_mass: chirp, mass_ratio: q };
}

/* ---------- Helpers ---------- */
function toPlotlyFig(resp) {
  let fig = resp?.figure ?? null;
  if (typeof fig === "string") {
    try {
      fig = JSON.parse(fig);
    } catch (e) {
      console.warn("Waves figure JSON.parse failed:", e);
      fig = null;
    }
  }
  if (!fig || !Array.isArray(fig.data)) {
    console.warn("Invalid or empty figure received for Waves PCA.");
    return { data: [], layout: { title: "No PCA data.", template: "plotly_dark" } };
  }
  return fig;
}

export default function WavesPage() {
  /** -------- data sources -------- */
  const {
    data: wavesResp,
    loading: wavesLoading,
    error: wavesError,
  } = useFetch("/api/waves/data");
  const { data: tableInfo } = useFetch("/api/waves/table");

  /** -------- tabs -------- */
  const [tab, setTab] = useState("explore"); // explore | patterns | predict

  /** -------- EXPLORE state -------- */
  const cols = tableInfo?.cols || [];
  const preview = tableInfo?.ok ? tableInfo.preview || [] : [];

  // guess column names as in Dash
  const nameKey = useMemo(
    () =>
      cols.find(
        (c) =>
          c.toLowerCase().includes("name") ||
          c.toLowerCase().includes("event") ||
          c.toLowerCase().includes("short")
      ),
    [cols]
  );
  const catKey = useMemo(
    () => cols.find((c) => c.toLowerCase() === "catalog") || null,
    [cols]
  );
  const verKey = useMemo(
    () => cols.find((c) => c.toLowerCase() === "version") || null,
    [cols]
  );
  const farKey = useMemo(
    () => cols.find((c) => c.toLowerCase().includes("far")) || null,
    [cols]
  );
  const chirpKey = useMemo(
    () =>
      cols.find((c) => c.toLowerCase().includes("chirp_mass_source")) ||
      cols.find((c) => c.toLowerCase().includes("chirp_mass")) ||
      null,
    [cols]
  );
  const redshiftKey = useMemo(
    () => cols.find((c) => c.toLowerCase() === "redshift") || null,
    [cols]
  );
  const snrKey = useMemo(() => {
    const cands = ["snr", "network_matched_filter_snr", "network_snr"];
    return cols.find((c) => cands.includes(c)) || cands.find((c) => cols.includes(c)) || null;
  }, [cols]);

  // domain values for sliders/dropdowns
  const catOpts = useMemo(() => {
    if (!catKey) return [];
    const set = new Set(preview.map((r) => r[catKey]).filter(Boolean));
    return Array.from(set).sort().map((v) => ({ label: v, value: v }));
  }, [preview, catKey]);

  const verOpts = useMemo(() => {
    if (!verKey) return [];
    const set = new Set(preview.map((r) => r[verKey]).filter(Boolean));
    return Array.from(set).sort().map((v) => ({ label: v, value: v }));
  }, [preview, verKey]);

  const farRange = useMemo(() => {
    if (!farKey) return { min: 0, max: 1, median: 0.5 };
    const vals = preview.map((r) => niceNumber(r[farKey], NaN)).filter((v) => Number.isFinite(v));
    if (!vals.length) return { min: 0, max: 1, median: 0.5 };
    vals.sort((a, b) => a - b);
    const mid = vals[Math.floor(vals.length / 2)];
    return { min: vals[0], max: vals.at(-1), median: mid };
  }, [preview, farKey]);

  const chirpRange = useMemo(() => {
    if (!chirpKey) return { min: 0, max: 100, q10: 10, q90: 60 };
    const vals = preview.map((r) => niceNumber(r[chirpKey], NaN)).filter((v) => Number.isFinite(v));
    if (!vals.length) return { min: 0, max: 100, q10: 10, q90: 60 };
    vals.sort((a, b) => a - b);
    const q = (p) => vals[Math.floor((vals.length - 1) * p)];
    return { min: vals[0], max: vals.at(-1), q10: q(0.1), q90: q(0.9) };
  }, [preview, chirpKey]);

  const redshiftRange = useMemo(() => {
    if (!redshiftKey) return { min: 0, max: 1, q10: 0.05, q90: 0.5 };
    const vals = preview.map((r) => niceNumber(r[redshiftKey], NaN)).filter((v) => Number.isFinite(v));
    if (!vals.length) return { min: 0, max: 1, q10: 0.05, q90: 0.5 };
    vals.sort((a, b) => a - b);
    const q = (p) => vals[Math.floor((vals.length - 1) * p)];
    return { min: vals[0], max: vals.at(-1), q10: q(0.1), q90: q(0.9) };
  }, [preview, redshiftKey]);

  // filters
  const [fCatalog, setFCatalog] = useState("");
  const [fVersion, setFVersion] = useState("");
  const [fFar, setFFar] = useState(farRange.median);
  const [fChirp, setFChirp] = useState([chirpRange.q10, chirpRange.q90]);
  const [fZ, setFZ] = useState([redshiftRange.q10, redshiftRange.q90]);

  // reset when ranges change (on new data)
  useEffect(() => {
    setFFar(farRange.median);
    setFChirp([chirpRange.q10, chirpRange.q90]);
    setFZ([redshiftRange.q10, redshiftRange.q90]);
    // eslint-disable-next-line
  }, [farRange.min, farRange.max, chirpRange.min, chirpRange.max, redshiftRange.min, redshiftRange.max]);

  // View All & Defaults
  function applyViewAll() {
    setFCatalog("");
    setFVersion("");
    setFFar(farRange.max);
    setFChirp([chirpRange.min, chirpRange.max]);
    setFZ([redshiftRange.min, redshiftRange.max]);
  }
  function applyDefaults() {
    setFCatalog("");
    setFVersion("");
    setFFar(farRange.median);
    setFChirp([chirpRange.q10, chirpRange.q90]);
    setFZ([redshiftRange.q10, redshiftRange.q90]);
  }

  // filtered data for scatter
  const filtered = useMemo(() => {
    if (!preview.length) return [];
    return preview.filter((r) => {
      if (fCatalog && r[catKey] !== fCatalog) return false;
      if (fVersion && r[verKey] !== fVersion) return false;
      const farV = niceNumber(r[farKey], Infinity);
      if (Number.isFinite(farV) && farV > fFar) return false;
      const cm = niceNumber(r[chirpKey], NaN);
      if (Number.isFinite(cm) && (cm < fChirp[0] || cm > fChirp[1])) return false;
      const z = niceNumber(r[redshiftKey], NaN);
      if (Number.isFinite(z) && (z < fZ[0] || z > fZ[1])) return false;
      return true;
    });
  }, [preview, fCatalog, fVersion, fFar, fChirp, fZ, catKey, verKey, farKey, chirpKey, redshiftKey]);

  const exploreFig = useMemo(() => {
    if (!filtered.length || !chirpKey || !redshiftKey) {
      return { data: [], layout: { title: "No data loaded.", template: "plotly_dark" } };
    }
    const x = filtered.map((r) => niceNumber(r[redshiftKey], NaN));
    const y = filtered.map((r) => niceNumber(r[chirpKey], NaN));
    const size = snrKey ? filtered.map((r) => niceNumber(r[snrKey], 5)) : [];

    const trace = {
      x,
      y,
      mode: "markers",
      type: "scatter",
      marker: { size: size.length ? size : 8, sizemode: size.length ? "diameter" : undefined, opacity: 0.85 },
      text: nameKey ? filtered.map((r) => r[nameKey]) : [],
      hovertemplate: `z (redshift): %{x:.3f}<br>chirp mass: %{y:.2f} M☉<br>%{text}`,
    };

    // color by catalog if present
    let data;
    if (catKey) {
      const byCat = {};
      filtered.forEach((r, i) => {
        const k = r[catKey] || "unknown";
        byCat[k] = byCat[k] || { ...trace, x: [], y: [], text: [], marker: { ...trace.marker } };
        byCat[k].x.push(x[i]);
        byCat[k].y.push(y[i]);
        if (trace.text.length) byCat[k].text.push(trace.text[i]);
      });
      data = Object.entries(byCat).map(([k, tr]) => ({ ...tr, name: k }));
    } else {
      data = [{ ...trace, name: "events" }];
    }

    return {
      data,
      layout: {
        title: "Chirp Mass vs Redshift of Detected Events",
        xaxis: { title: "Redshift" },
        yaxis: { title: "Chirp Mass (M☉)" },
        template: "plotly_dark",
        paper_bgcolor: "#0a192f",
        plot_bgcolor: "#0a192f",
        font: { color: "white" },
        margin: { t: 40, r: 10, b: 50, l: 60 },
      },
    };
  }, [filtered, catKey, nameKey, chirpKey, redshiftKey, snrKey]);

  const [eventDetails, setEventDetails] = useState("Click on a point to view event details.");

  /** -------- PATTERNS (PCA) state -------- */
  const [pcaFig, setPcaFig] = useState(() => toPlotlyFig(wavesResp));
  const [pcaBusy, setPcaBusy] = useState(false);
  const [pcaMsg, setPcaMsg] = useState("");

  // init from /api/waves/data
  useEffect(() => {
    const fig = toPlotlyFig(wavesResp);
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
  }, [wavesResp]);

  // Curated candidate list and selection (max 6)
  const numericCandidates = useMemo(() => {
    const present = new Set(cols.map((c) => c.toString()));
    return PCA_ALLOWLIST.filter((c) => present.has(c));
  }, [cols]);

  const [pcaFeatures, setPcaFeatures] = useState([]);
  useEffect(() => {
    if (!pcaFeatures.length && numericCandidates.length) {
      setPcaFeatures(numericCandidates.slice(0, Math.min(4, PCA_MAX_FEATURES)));
    }
  }, [numericCandidates, pcaFeatures.length]);

  async function recomputePCA() {
    if (pcaFeatures.length < 2) {
      setPcaMsg("Pick at least 2 features.");
      return;
    }
    setPcaBusy(true);
    setPcaMsg("Recomputing…");
    try {
      const json = await postJSON("/api/waves/pca", { features: pcaFeatures });
      const fig = toPlotlyFig(json);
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
      setPcaMsg("OK");
    } catch (e) {
      // fallback to default
      console.warn("POST /api/waves/pca failed, falling back to default /api/waves/data:", e);
      setPcaMsg("Backend PCA endpoint not available; showing default.");
    } finally {
      setPcaBusy(false);
    }
  }

  /** -------- PREDICT state -------- */
  const [m1, setM1] = useState(40);
  const [m2, setM2] = useState(30);
  const [chiEff, setChiEff] = useState(0.0);
  const [snr, setSNR] = useState(20);
  const [dist, setDist] = useState(800);
  const [pred, setPred] = useState(null);
  const [predFig, setPredFig] = useState({});

  async function doPredict() {
    const { chirp_mass, mass_ratio } = deriveFromMasses(m1, m2);
    const payload = { chirp_mass, mass_ratio, snr };
    const json = await postJSON("/api/waves/predict", payload);
    setPred({
      ...json,
      _derived: {
        chirp_mass: Number(chirp_mass.toFixed(2)),
        mass_ratio: Number(mass_ratio.toFixed(2)),
        snr,
        chi_eff: chiEff,
        distance_input: dist,
      },
    });

    setPredFig({
      data: [
        {
          x: [json.predicted_luminosity_distance ?? null],
          y: [json.confidence_probability ?? null],
          mode: "markers+text",
          text: ["Predicted Event"],
          textposition: "top center",
          marker: { size: 14 },
          type: "scatter",
          name: "Prediction",
        },
      ],
      layout: {
        title: "Confidence vs Predicted Distance",
        xaxis: { title: "Predicted Distance (Mpc)" },
        yaxis: { title: "Detection Confidence" },
        template: "plotly_dark",
        paper_bgcolor: "#0a192f",
        plot_bgcolor: "#0a192f",
        font: { color: "white" },
        margin: { t: 40, r: 10, b: 50, l: 60 },
      },
    });
  }

  const totalCount = preview.length;
  const shownCount = filtered.length;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">🌊 The Waves We Hear (Gravitational Waves)</h1>

      <PageIntro
        title="Explore detections, see patterns, and predict events"
        subtitle="This mirrors your original Dash app layout: filters over real events, a PCA-based pattern view, and a parametric predictor."
        bullets={[
          "Use the Explore tab to filter catalogs and ranges.",
          "PCA view compresses multi-dimensional properties into 2D.",
          "Predict tab derives chirp mass & mass ratio from m1/m2 like your original.",
        ]}
      />

      {/* --- Tabs header --- */}
      <div className="flex gap-2">
        {[
          ["explore", "Explore Events"],
          ["patterns", "Patterns in the Data"],
          ["predict", "Predict an Event"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-xl ${
              tab === key ? "bg-indigo-600 text-white" : "bg-neutral-800 text-neutral-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* --- EXPLORE --- */}
      {tab === "explore" && (
        <div className="grid grid-cols-12 gap-4">
          {/* filters */}
          <div className="col-span-12 lg:col-span-3">
            <div className="bg-neutral-900 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">🔎 Filters</h3>
                <span className="text-xs text-neutral-400">
                  Showing <b>{shownCount}</b>/<b>{totalCount}</b>
                </span>
              </div>

              {/* Quick actions */}
              <div className="flex gap-2">
                <button
                  onClick={applyViewAll}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm"
                  title="Clear dropdowns and stretch all ranges to min/max"
                >
                  View All
                </button>
                <button
                  onClick={applyDefaults}
                  className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-sm"
                  title="Reset to defaults (q10–q90, median FAR)"
                >
                  Defaults
                </button>
              </div>

              <Select
                label="Catalog"
                value={fCatalog}
                onChange={setFCatalog}
                options={[{ label: "All", value: "" }, ...catOpts]}
              />
              <Select
                label="Version"
                value={fVersion}
                onChange={setFVersion}
                options={[{ label: "All", value: "" }, ...verOpts]}
              />
              <Slider
                label={`FAR ≤ (${farRange.min.toFixed(2)} – ${farRange.max.toFixed(2)})`}
                value={fFar}
                min={farRange.min}
                max={farRange.max}
                step={Math.max((farRange.max - farRange.min) / 100, 0.01)}
                onChange={setFFar}
              />
              <Slider
                label={`Chirp mass range (${chirpRange.min.toFixed(1)}–${chirpRange.max.toFixed(1)} M☉)`}
                value={fChirp[0]}
                min={chirpRange.min}
                max={chirpRange.max}
                step={1}
                onChange={(v) => setFChirp(([_, hi]) => [v, hi])}
              />
              <Slider
                label="Chirp mass max"
                value={fChirp[1]}
                min={chirpRange.min}
                max={chirpRange.max}
                step={1}
                onChange={(v) => setFChirp(([lo, _]) => [lo, v])}
              />
              <Slider
                label={`Redshift min (${redshiftRange.min.toFixed(3)}–${redshiftRange.max.toFixed(3)})`}
                value={fZ[0]}
                min={redshiftRange.min}
                max={redshiftRange.max}
                step={0.01}
                onChange={(v) => setFZ(([_, hi]) => [v, hi])}
              />
              <Slider
                label="Redshift max"
                value={fZ[1]}
                min={redshiftRange.min}
                max={redshiftRange.max}
                step={0.01}
                onChange={(v) => setFZ(([lo, _]) => [lo, v])}
              />
            </div>
          </div>

          {/* scatter */}
          <div className="col-span-12 lg:col-span-6">
            <div className="bg-neutral-900 rounded-2xl p-2">
              <PlotlyChart
                data={exploreFig.data}
                layout={exploreFig.layout}
                onClick={(ev) => {
                  try {
                    const p = ev?.points?.[0];
                    if (!p) return;
                    const nm = p?.text;
                    if (!nm || !nameKey) {
                      setEventDetails("Event details unavailable.");
                      return;
                    }
                    const row = filtered.find((r) => r[nameKey] === nm);
                    if (!row) {
                      setEventDetails("Event details unavailable.");
                      return;
                    }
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
                  } catch {
                    setEventDetails("Event details unavailable.");
                  }
                }}
              />
            </div>
          </div>

          {/* details */}
          <div className="col-span-12 lg:col-span-3">
            <div className="bg-neutral-900 rounded-2xl p-4">
              <h3 className="font-medium mb-2">📘 Event Details</h3>
              <pre className="text-sm whitespace-pre-wrap">{eventDetails}</pre>
            </div>
          </div>
        </div>
      )}

      {/* --- PATTERNS (PCA) --- */}
      {tab === "patterns" && (
        <div className="grid grid-cols-12 gap-4">
          {/* Sidebar */}
          <div className="col-span-12 lg:col-span-3">
            <div className="bg-neutral-900 rounded-2xl p-4">
              <h3 className="font-medium mb-2">⚙️ PCA Settings</h3>

              {wavesLoading && <p className="text-sm text-neutral-400">Loading default PCA…</p>}
              {wavesError && (
                <p className="text-sm text-red-400">Failed to load PCA: {String(wavesError)}</p>
              )}

              <p className="text-xs text-neutral-400 mb-2">Choose 2+ numeric features:</p>

              <div className="max-h-48 overflow-auto pr-1 space-y-1">
                {numericCandidates.map((c) => {
                  const checked = pcaFeatures.includes(c);
                  const atLimit = !checked && pcaFeatures.length >= PCA_MAX_FEATURES;
                  return (
                    <label key={c} className="flex items-center gap-2 text-sm">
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
                      <span className={atLimit ? "opacity-50" : ""}>{c}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-neutral-500">
                  {pcaFeatures.length}/{PCA_MAX_FEATURES} selected
                </span>
                <button
                  onClick={recomputePCA}
                  disabled={pcaBusy || pcaFeatures.length < 2}
                  className={`px-3 py-2 rounded-lg text-white text-sm ${
                    pcaBusy || pcaFeatures.length < 2
                      ? "bg-indigo-400 cursor-not-allowed"
                      : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                  title="Recompute PCA with selected features"
                >
                  🔁 Recompute PCA
                </button>
              </div>

              <p className="text-xs mt-2 text-neutral-500">
                {pcaMsg || "PCA is computed on your events file and clustered in 2D."}
              </p>
            </div>
          </div>

          {/* PCA plot */}
          <div className="col-span-12 lg:col-span-9">
            <div className="bg-neutral-900 rounded-2xl p-2">
              <PlotlyChart data={pcaFig.data} layout={pcaFig.layout} />
            </div>
          </div>
        </div>
      )}

      {/* --- PREDICT --- */}
      {tab === "predict" && (
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-12 lg:col-span-4">
            <div className="bg-neutral-900 rounded-2xl p-4 space-y-4">
              <h3 className="font-medium">⚙️ Adjust Parameters</h3>

              <Slider label="Primary Mass (M☉)" value={m1} min={5} max={100} step={1} onChange={setM1} />
              <Slider label="Secondary Mass (M☉)" value={m2} min={5} max={100} step={1} onChange={setM2} />
              <Slider label="Effective Spin (χ_eff)" value={chiEff} min={-1} max={1} step={0.1} onChange={setChiEff} />
              <Slider label="Network SNR" value={snr} min={5} max={100} step={1} onChange={setSNR} />
              <Slider label="Luminosity Distance (Mpc)" value={dist} min={100} max={5000} step={50} onChange={setDist} />

              <button onClick={doPredict} className="w-full px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600">
                🎧 Predict Event
              </button>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-8">
            <div className="bg-neutral-900 rounded-2xl p-4">
              <h3 className="font-medium mb-2">📊 Prediction Results</h3>
              <ResultCard data={pred} />
              <div className="mt-4">
                <PlotlyChart data={predFig.data || []} layout={predFig.layout || {}} />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
