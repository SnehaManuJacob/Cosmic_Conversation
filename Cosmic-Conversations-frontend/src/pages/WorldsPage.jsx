import { useEffect, useMemo, useState } from "react";
import SchemaForm from "../components/SchemaForm";
import { postJSON } from "../lib/api";
import PlotlyChart from "../components/PlotlyChart";

export default function WorldsPage() {
  const [result, setResult] = useState(null);
  const [lastInput, setLastInput] = useState(null);
  const [serverFig, setServerFig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);

  // Fetch server-generated 3D figure
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setErr(null);

        const res = await fetch("/api/worlds/data", { credentials: "same-origin" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();

        let fig = json?.figure;

        // If backend accidentally returns a string, parse it.
        if (typeof fig === "string") {
          try {
            fig = JSON.parse(fig);
          } catch {
            throw new Error("Figure came as a string but JSON.parse failed");
          }
        }

        // Guard: ensure Plotly shape
        if (!fig || !Array.isArray(fig.data)) {
          console.warn("Worlds figure had unexpected shape; using empty figure.");
          fig = { data: [], layout: { title: "Other Worlds (no data)" } };
        }

        if (!cancelled) setServerFig(fig);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const traces = useMemo(() => {
    const base = Array.isArray(serverFig?.data) ? [...serverFig.data] : [];

    if (result && lastInput) {
      // Overlay the user's planet on the same axes used by the backend figure:
      // x = radius (R⊕), y = mass (M⊕), z = temperature (K).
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
        marker: { size: 6, symbol: "diamond" },
        name: "Your planet",
        hovertemplate:
          "R: %{x:.2f} R⊕<br>M: %{y:.2f} M⊕<br>T_eq: %{z:.0f} K<br>%{text}",
      });
    }

    return base;
  }, [serverFig, result, lastInput]);

  // Stable default layout if server didn’t send one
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
    return base;
  }, [serverFig]);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">🪐 The Worlds We Dream Of (Exoplanets)</h1>

      {/* 🔸 Auto-generated form from /api/worlds/schema */}
      <SchemaForm
  moduleName="worlds"
  onSubmit={async (values, schema) => {
    // helper to coerce empty-string/nullish to undefined, else Number
    const numOrUndef = (v) =>
      v === undefined || v === null || v === "" ? undefined : Number(v);

    const clean = {
      radius: Number(values.radius),
      mass: Number(values.mass),
      temperature: numOrUndef(values.temperature),

      // IMPORTANT: send the extra 3 features if provided
      star_mass: numOrUndef(values.star_mass),
      star_radius: numOrUndef(values.star_radius),
      orbital_period: numOrUndef(values.orbital_period),
      // (You don’t need 'extras' since your model expects exactly these 6.)
    };

    // optional: quick sanity log in the browser devtools
    console.log("Worlds POST payload:", clean);

    const json = await postJSON(schema.predict_endpoint, clean);
    setLastInput(clean);
    setResult(json);
  }}
/>

      {/* 🔹 Plotly chart */}
      <div className="bg-neutral-900 p-4 rounded-2xl h-[460px]">
        {loading && <div className="text-sm text-neutral-400">Loading chart…</div>}
        {err && (
          <div className="text-sm text-red-400">
            Failed to load worlds figure: {String(err.message || err)}
          </div>
        )}
        {!loading && !err && (
          <PlotlyChart
  key={JSON.stringify({
    n: Array.isArray(serverFig?.data) ? serverFig.data.length : 0,
    t: serverFig?.data?.[0]?.type ?? "none",
  })}
  data={Array.isArray(traces) ? traces : []}
  layout={layout || { title: "Other Worlds" }}
/>
        )}
      </div>

      {/* 🔹 Prediction result (worlds heuristics) */}
      {result && (
        <div className="bg-gradient-to-br from-neutral-900 to-neutral-950 border border-neutral-800 rounded-2xl p-6 shadow-lg space-y-4">
          <h2 className="text-xl font-semibold text-emerald-400 flex items-center gap-2">
            🌱 Habitability Summary
          </h2>

          <div className="grid sm:grid-cols-2 gap-4 text-left text-neutral-300">
            {result.habitability_label && (
              <div>
                <p className="text-sm text-neutral-500">Assessment</p>
                <p className="text-lg font-medium text-indigo-400">
                  {result.habitability_label}
                </p>
              </div>
            )}

            {typeof result.habitability_score === "number" && (
              <div>
                <p className="text-sm text-neutral-500">Habitability Score</p>
                <p className="text-lg font-medium text-emerald-400">
                  {(result.habitability_score * 100).toFixed(1)}%
                </p>
              </div>
            )}

            {typeof result.relative_temperature === "number" && (
              <div>
                <p className="text-sm text-neutral-500">Relative Temperature</p>
                <p className="text-lg font-medium text-sky-400">
                  {result.relative_temperature} × Earth
                </p>
              </div>
            )}

            {lastInput && (
              <div>
                <p className="text-sm text-neutral-500">Your Input</p>
                <p className="text-sm">
                  Radius: <span className="text-neutral-200">{lastInput.radius} R⊕</span>,&nbsp;
                  Mass: <span className="text-neutral-200">{lastInput.mass} M⊕</span>,&nbsp;
                  Temp: <span className="text-neutral-200">{lastInput.temperature ?? 288} K</span>
                </p>
              </div>
            )}
          </div>

          {result.note && (
            <p className="text-sm text-neutral-500 border-t border-neutral-800 pt-3 italic">
              {result.note}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
