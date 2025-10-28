// src/pages/StarsPage.jsx
import React, { useEffect, useRef, useState, useMemo } from "react";
import { postJSON } from "../lib/api";

/**
 * Canvas HR Diagram Explorer
 * - fetches /api/stars/data (plotly-like figure)
 * - draws a canvas scatter with glow, legend, hover tooltip
 * - interactive sliders for Temperature, Radius, Magnitude (no predict button)
 * - dynamic narrative + science info panels
 *
 * Drop this file in as src/pages/StarsPage.jsx (replace existing).
 */

const COLOR_PALETTE = {
  red: "#ff6b6b",
  orange: "#ffb36b",
  yellow: "#ffe96b",
  white: "#e6f2ff",
  blue: "#6bb7ff",
  gold: "#ffd966",
  gray: "#9aa0a6",
};

const TYPE_COLOR_MAP = {
  // fallback mapping by cluster index / label -> color
  0: COLOR_PALETTE.red,
  1: COLOR_PALETTE.blue,
  2: COLOR_PALETTE.yellow,
  3: COLOR_PALETTE.orange,
  // string-based spectral colors
  "M": COLOR_PALETTE.red,
  "K": COLOR_PALETTE.orange,
  "G": COLOR_PALETTE.yellow,
  "F": COLOR_PALETTE.white,
  "A": COLOR_PALETTE.white,
  "B": COLOR_PALETTE.blue,
  "O": COLOR_PALETTE.blue,
};

function niceNum(n, digits = 0) {
  if (!isFinite(n)) return "";
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString();
  return n.toFixed(digits);
}

export default function StarsPage() {
  const canvasRef = useRef(null);
  const wrapperRef = useRef(null);
  const tooltipRef = useRef(null);

  const [fig, setFig] = useState(null);
  const [points, setPoints] = useState([]); // {x:temp, y:logL, color, text, rawIndex}
  const [bounds, setBounds] = useState(null); // {minT,maxT,minL,maxL}
  const [temp, setTemp] = useState(5800);
  const [radius, setRadius] = useState(1.0);
  const [mag, setMag] = useState(4.83);
  const [hovered, setHovered] = useState(null);
  const [sun, setSun] = useState({ temp: 5778, logL: 0.0 });
  const [showLegend, setShowLegend] = useState(true);

  // fetch server figure
  useEffect(() => {
    fetch("/api/stars/data")
      .then((r) => r.json())
      .then((d) => {
        setFig(d.figure || d);
      })
      .catch(() => setFig(null));
  }, []);

  // Build points from plotly-like figure
  useEffect(() => {
    if (!fig || !fig.data) {
      setPoints([]);
      setBounds(null);
      return;
    }

    const combined = [];
    let minT = Infinity, maxT = -Infinity, minL = Infinity, maxL = -Infinity;

    fig.data.forEach((trace, tIndex) => {
      // trace.x, trace.y arrays expected
      const xs = trace.x || [];
      const ys = trace.y || [];
      const texts = trace.text || [];
      // marker color may be scalar (string) or array
      const marker = trace.marker || {};
      const mcolor = marker.color;
      // If color is numeric array, generate colors from mapping or palette
      for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
        const rawX = Number(xs[i]);
        const rawY = Number(ys[i]);
        if (!isFinite(rawX) || !isFinite(rawY)) continue;

        // determine color:
        let color = COLOR_PALETTE.gray;
        // 1) if trace has a named type in trace.name
        if (trace.name && typeof trace.name === "string") {
          // map known words to a palette
          const n = trace.name.toLowerCase();
          if (n.includes("red") || n.includes("m")) color = TYPE_COLOR_MAP["M"];
          else if (n.includes("orange") || n.includes("k")) color = TYPE_COLOR_MAP["K"];
          else if (n.includes("yellow") || n.includes("g")) color = TYPE_COLOR_MAP["G"];
          else if (n.includes("white") || n.includes("a") || n.includes("f")) color = TYPE_COLOR_MAP["A"];
          else if (n.includes("blue") || n.includes("b") || n.includes("o")) color = TYPE_COLOR_MAP["B"];
          else color = TYPE_COLOR_MAP[tIndex] || COLOR_PALETTE.gray;
        }
        // 2) else if marker.color is a scalar string
        if (typeof mcolor === "string") {
          color = mcolor;
        }
        // 3) else if marker.color is array-like, use element
        if (Array.isArray(mcolor) && mcolor.length > i) {
          const v = mcolor[i];
          // if numeric cluster -> map via TYPE_COLOR_MAP
          if (typeof v === "number" && TYPE_COLOR_MAP.hasOwnProperty(v)) color = TYPE_COLOR_MAP[v];
          else if (typeof v === "string") color = v;
        }

        combined.push({
          x: rawX,
          y: rawY,
          color,
          text: texts && texts[i] ? texts[i] : null,
          traceName: trace.name || `trace ${tIndex}`,
          traceIndex: tIndex,
        });

        if (rawX < minT) minT = rawX;
        if (rawX > maxT) maxT = rawX;
        if (rawY < minL) minL = rawY;
        if (rawY > maxL) maxL = rawY;
      }
    });

    // if empty, try small mock
    if (combined.length === 0) {
      setPoints([]);
      setBounds({ minT: 2500, maxT: 35000, minL: -5, maxL: 6 });
      return;
    }

    setPoints(combined);
    setBounds({ minT, maxT, minL, maxL });
  }, [fig]);

  // responsive canvas redraw
  useEffect(() => {
    function draw() {
      const canvas = canvasRef.current;
      const wrap = wrapperRef.current;
      const tt = tooltipRef.current;
      if (!canvas || !wrap || !bounds) return;
      const dpr = window.devicePixelRatio || 1;
      const { width: clientW } = wrap.getBoundingClientRect();
      const width = Math.max(380, Math.floor(clientW * 0.62)); // right-hand plot area
      const height = Math.max(420, Math.floor(clientW * 0.62 * 0.65));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // clear
      ctx.clearRect(0, 0, width, height);

      // padding
      const pad = { l: 60, r: 20, t: 30, b: 46 };
      const plotW = width - pad.l - pad.r;
      const plotH = height - pad.t - pad.b;

      // scales (x is temperature but we want reversed hot->cool left->right)
      const minT = bounds.minT;
      const maxT = bounds.maxT;
      const minL = bounds.minL;
      const maxL = bounds.maxL;

      const xScale = (val) => {
        // reverse: high T -> left
        const tnorm = (val - minT) / (maxT - minT || 1);
        return pad.l + (1 - tnorm) * plotW;
      };
      const yScale = (val) => {
        const ynorm = (val - minL) / (maxL - minL || 1);
        return pad.t + (1 - ynorm) * plotH;
      };

      // draw grid lines
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      // horizontal ticks
      for (let i = 0; i <= 6; i++) {
        const y = pad.t + (i / 6) * plotH;
        ctx.moveTo(pad.l, y);
        ctx.lineTo(width - pad.r, y);
      }
      // vertical ticks
      for (let i = 0; i <= 6; i++) {
        const x = pad.l + (i / 6) * plotW;
        ctx.moveTo(x, pad.t);
        ctx.lineTo(x, height - pad.b);
      }
      ctx.stroke();

      // axes labels
      ctx.fillStyle = "#bfc7d1";
      ctx.font = "13px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Temperature (K — hot → cool)", pad.l + plotW / 2, height - 14);
      // y-axis label rotated
      ctx.save();
      ctx.translate(16, pad.t + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillText("log\u2091(L / L\u2609)", 0, 0);
      ctx.restore();

      // draw each point (with glow)
      points.forEach((p) => {
        const cx = xScale(p.x);
        const cy = yScale(p.y);
        // glow
        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = p.color || COLOR_PALETTE.gray;
        // soft glow
        ctx.shadowColor = p.color || COLOR_PALETTE.gray;
        ctx.shadowBlur = 6;
        ctx.globalAlpha = 0.9;
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // draw sun marker
      const sunX = xScale(sun.temp);
      const sunY = yScale(sun.logL);
      ctx.beginPath();
      ctx.fillStyle = COLOR_PALETTE.gold;
      ctx.arc(sunX, sunY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("☀️ Sun", sunX + 8, sunY + 4);

      // if user selection point (temp,radius) overlay predicted
      const userLogL = Math.log10((radius ** 2) * ((temp / 5778.0) ** 4));
      const userX = xScale(temp);
      const userY = yScale(userLogL);
      ctx.beginPath();
      ctx.fillStyle = "rgba(255,215,0,1)";
      ctx.shadowColor = "rgba(255,215,0,0.7)";
      ctx.shadowBlur = 12;
      ctx.arc(userX, userY, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#000";
      ctx.font = "11px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("You", userX, userY + 3);

      // annotations (Main sequence band guide lines)
      // simple text marks
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Main Sequence", pad.l + 6, pad.t + plotH * 0.65);
      ctx.fillText("Giants", pad.l + 6, pad.t + plotH * 0.28);
      ctx.fillText("White Dwarfs", pad.l + plotW * 0.7, pad.t + plotH * 0.95);

      // legend
      if (showLegend) {
        const legendX = width - pad.r - 120;
        let ley = pad.t + 6;
        const legendItems = [
          { label: "Red / M", color: TYPE_COLOR_MAP["M"] || COLOR_PALETTE.red },
          { label: "Orange / K", color: TYPE_COLOR_MAP["K"] || COLOR_PALETTE.orange },
          { label: "Yellow / G (Sun)", color: TYPE_COLOR_MAP["G"] || COLOR_PALETTE.yellow },
          { label: "White / A-F", color: TYPE_COLOR_MAP["A"] || COLOR_PALETTE.white },
          { label: "Blue / O-B", color: TYPE_COLOR_MAP["B"] || COLOR_PALETTE.blue },
        ];
        legendItems.forEach((it) => {
          ctx.fillStyle = it.color;
          ctx.beginPath();
          ctx.arc(legendX, ley + 6, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#cbd5e1";
          ctx.font = "12px Inter, system-ui, sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(it.label, legendX + 14, ley + 10);
          ley += 24;
        });
      }

      // store scales for mouse interactions
      canvasRef.current._scales = { xScale, yScale, pad, width, height, points };
    }

    // redraw now
    draw();

    // redraw on resize
    const ro = new ResizeObserver(() => draw());
    if (wrapperRef.current) ro.observe(wrapperRef.current);
    return () => ro.disconnect();
  }, [points, bounds, temp, radius, mag, sun, showLegend]);

  // mouse move handler for tooltip & hover
  useEffect(() => {
    const canvas = canvasRef.current;
    const tooltip = tooltipRef.current;
    if (!canvas) return;
    function onMove(e) {
      const rc = canvas.getBoundingClientRect();
      const mx = e.clientX - rc.left;
      const my = e.clientY - rc.top;
      const scales = canvas._scales;
      if (!scales) return;
      const { xScale, yScale, pad, width, height, points: pts } = scales;
      // find nearest point within threshold
      let nearest = null;
      let distMin = 14; // px threshold
      for (let p of pts) {
        const px = xScale(p.x);
        const py = yScale(p.y);
        const dx = px - mx;
        const dy = py - my;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < distMin) {
          distMin = d;
          nearest = { p, px, py };
        }
      }
      if (nearest) {
        const { p, px, py } = nearest;
        // show tooltip
        tooltip.style.display = "block";
        tooltip.style.left = Math.min(rc.width - 220, mx + 16) + "px";
        tooltip.style.top = Math.max(6, my + 6) + "px";
        tooltip.innerHTML = `<div style="font-weight:600">${p.traceName || "Star"}</div>
          <div style="font-size:12px;color:#cbd5e1;">T: ${niceNum(p.x,0)} K</div>
          <div style="font-size:12px;color:#cbd5e1;">logL: ${niceNum(p.y,3)}</div>
          ${p.text ? `<div style="font-size:12px;color:#9aa0a6;margin-top:4px">${p.text}</div>` : ""}`;
        setHovered(p);
      } else {
        tooltip.style.display = "none";
        setHovered(null);
      }
    }
    function onLeave() {
      tooltip.style.display = "none";
      setHovered(null);
    }
    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("mouseleave", onLeave);
    return () => {
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("mouseleave", onLeave);
    };
  }, [points, bounds]);

  // dynamic explanatory text (why it matters)
  const explanation = useMemo(() => {
    const lines = [];
    // main relationships
    lines.push("Key relationships:");
    lines.push("• Temperature (x-axis) correlates with color and spectral class (hotter → bluer).");
    lines.push("• Luminosity (y-axis) is total power output; scale shown as log₁₀(L/L☉).");
    lines.push("• Luminosity ∝ R² T⁴ (Stefan–Boltzmann) — radius & temperature both matter.");
    lines.push("");
    lines.push("How to use this explorer:");
    lines.push("• Move Temperature and Radius to see where 'your star' would sit.");
    lines.push("• Hover points to inspect catalog stars (Teff & logL).");
    lines.push("• The Sun is shown as a gold marker — use it as a reference point.");
    return lines.join("\n");
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#04040a] via-[#060610] to-[#09091a] text-neutral-100 p-6">
      <div className="max-w-7xl mx-auto grid lg:grid-cols-3 gap-6">
        {/* Left controls + narrative */}
        <div className="lg:col-span-1 space-y-4 sticky top-6 self-start">
          <div className="bg-neutral-900/60 p-5 rounded-2xl border border-neutral-800">
            <h1 className="text-2xl font-bold">🌟 The Light We See</h1>
            <p className="text-neutral-400 text-sm mt-2">
              Explore the Hertzsprung–Russell diagram — temperature vs luminosity. Move the sliders to place a hypothetical
              star and learn what its color, brightness and life stage imply.
            </p>
          </div>

          <div className="bg-neutral-900/60 p-5 rounded-2xl border border-neutral-800">
            <h2 className="font-semibold text-lg">Interactive controls</h2>

            <label className="block mt-3 text-sm text-neutral-300">Temperature (K)</label>
            <input
              type="range"
              min="2000"
              max="40000"
              step="50"
              value={temp}
              onChange={(e) => setTemp(Number(e.target.value))}
              className="w-full mt-2"
            />
            <div className="text-xs text-neutral-400 mt-1">Current: {Math.round(temp)} K</div>

            <label className="block mt-3 text-sm text-neutral-300">Radius (R☉)</label>
            <input
              type="range"
              min="0.1"
              max="30"
              step="0.01"
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full mt-2"
            />
            <div className="text-xs text-neutral-400 mt-1">Current: {radius} R☉</div>

            <label className="block mt-3 text-sm text-neutral-300">Absolute Magnitude (Mv)</label>
            <input
              type="range"
              min="-10"
              max="20"
              step="0.01"
              value={mag}
              onChange={(e) => setMag(Number(e.target.value))}
              className="w-full mt-2"
            />
            <div className="text-xs text-neutral-400 mt-1">Current: {mag} (Mv)</div>

            <div className="mt-4 text-sm">
              <button
                onClick={() => {
                  // center to sun
                  setTemp(5778);
                  setRadius(1);
                  setMag(4.83);
                }}
                className="bg-indigo-600 px-3 py-2 rounded-md text-sm"
              >
                Reset to Sun
              </button>
              <label className="ml-3 text-sm text-neutral-400"><input type="checkbox" checked={showLegend} onChange={(e)=>setShowLegend(e.target.checked)} className="mr-2" />Legend</label>
            </div>
          </div>

          <div className="bg-neutral-900/60 p-5 rounded-2xl border border-neutral-800 text-sm leading-relaxed">
            <h3 className="font-semibold">What you're seeing</h3>
            <p className="text-neutral-300 mt-2">
              The vertical axis shows <strong>log luminosity</strong> relative to the Sun. The horizontal axis shows
              temperature (hot → cool). Most stars lie along the <strong>main sequence</strong> — that diagonal band.
            </p>

            <pre className="bg-transparent mt-3 text-xs text-neutral-400 whitespace-pre-wrap">{explanation}</pre>
          </div>

          <div className="bg-neutral-900/60 p-5 rounded-2xl border border-neutral-800">
            <h3 className="font-semibold">Quick science (human story)</h3>
            <ul className="text-sm text-neutral-300 mt-2 space-y-2">
              <li><strong>Stars forge elements:</strong> heavy atoms are made inside stars; their deaths scatter the ingredients of life.</li>
              <li><strong>Habitable zones:</strong> luminosity tells us where liquid water could exist around a star.</li>
              <li><strong>Stellar ages:</strong> position on HR → age estimate (young, middle-aged, dying).</li>
            </ul>
          </div>
        </div>

        {/* Right plot area (canvas) - span 2 columns */}
        <div ref={wrapperRef} className="lg:col-span-2 bg-neutral-900/10 rounded-2xl p-6 border border-neutral-800">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold">Hertzsprung–Russell Diagram</h2>
              <p className="text-neutral-400 text-sm">Temperature vs luminosity — hover points to inspect catalog stars.</p>
            </div>
            <div className="text-sm text-neutral-400">
              <div>Sun: {sun.temp} K • logL {sun.logL}</div>
              <div>Your star: T {Math.round(temp)} K • R {radius} R☉ • logL {Math.round(Math.log10((radius ** 2) * ((temp / 5778) ** 4))*1000)/1000}</div>
            </div>
          </div>

          <div style={{ position: "relative", marginTop: 12 }}>
            <canvas ref={canvasRef} style={{ width: "100%", height: 520, borderRadius: 6 }} />
            <div
              ref={tooltipRef}
              style={{
                display: "none",
                position: "absolute",
                pointerEvents: "none",
                background: "rgba(10,12,20,0.95)",
                padding: 10,
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,0.06)",
                color: "#e6eef7",
                fontSize: 12,
                maxWidth: 220,
                zIndex: 20,
              }}
            />
          </div>

          {/* star preview below */}
          <div className="mt-4 grid grid-cols-3 gap-4">
            <div className="col-span-1 bg-neutral-900/60 p-4 rounded-lg border border-neutral-800">
              <h4 className="font-semibold">Star preview</h4>
              <div className="mt-3 h-28 flex items-center justify-center">
                {/* simple CSS star preview */}
                <div style={{
                  width: Math.min(140, Math.max(30, Math.pow((radius**2)*((temp/5778)**4), 0.25)*32)),
                  height: Math.min(140, Math.max(30, Math.pow((radius**2)*((temp/5778)**4), 0.25)*32)),
                  borderRadius: "50%",
                  background: (temp>10000?COLOR_PALETTE.blue:temp>6000?COLOR_PALETTE.yellow:temp>4000?COLOR_PALETTE.orange:COLOR_PALETTE.red),
                  boxShadow: "0 0 30px rgba(255,255,255,0.06), 0 0 60px rgba(255,215,0,0.08)",
                  display: "inline-block",
                }} />
              </div>
              <div className="text-xs text-neutral-400 mt-2">
                Color is driven by temperature; size and brightness by radius.
              </div>
            </div>

            <div className="col-span-2 bg-neutral-900/60 p-4 rounded-lg border border-neutral-800">
              <h4 className="font-semibold">Interpretation</h4>
              <p className="text-neutral-300 text-sm mt-2">
                Move the sliders and watch how the star's position changes on the HR diagram.
                If you increase temperature while keeping radius small, you'll move left and up (hotter and brighter per area).
                Increasing radius at fixed temperature moves you up (bigger surface area → more total light).
                The HR diagram condenses these relationships into a visual map astronomers use to classify and date stars.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}