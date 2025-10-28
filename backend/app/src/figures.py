# app/src/figures.py
import re
from functools import lru_cache
from typing import Optional

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import plotly.io as pio
from sklearn.decomposition import PCA

from app.src.paths import csv_path

# ----------------------------- helpers ---------------------------------------


def _safe_read_csv(path, **kwargs) -> Optional[pd.DataFrame]:
    """
    Try a few encodings and parsers; tolerate minor bad lines.
    """
    for enc in ("utf-8", "utf-8-sig", "latin-1"):
        for eng in ("c", "python"):
            try:
                return pd.read_csv(
                    path, encoding=enc, engine=eng, on_bad_lines="skip", **kwargs
                )
            except TypeError:
                # pandas < 1.3 doesn't support on_bad_lines
                try:
                    return pd.read_csv(path, encoding=enc, engine=eng, **kwargs)
                except Exception:
                    pass
            except Exception:
                pass
    return None


def _norm(name: str) -> str:
    import re as _re

    return _re.sub(r"[^a-z0-9]+", "", str(name).lower())


def _first_col(df: pd.DataFrame, aliases) -> Optional[pd.Series]:
    if df is None or df.empty:
        return None
    norm_map = {_norm(c): c for c in df.columns}

    # exact normalized match
    for a in aliases:
        a_norm = _norm(a)
        if a_norm in norm_map:
            return df[norm_map[a_norm]]

    # substring normalized match
    for a in aliases:
        a_norm = _norm(a)
        for k, orig in norm_map.items():
            if a_norm in k:
                return df[orig]
    return None


def _downsample_xy(x, y, max_points=4000):
    n = len(x)
    if n <= max_points:
        return x, y
    idx = np.random.RandomState(42).choice(n, size=max_points, replace=False)
    return x[idx], y[idx]


def _downsample_xyz(x, y, z, max_points=4000, text=None):
    n = len(x)
    if n <= max_points:
        return (x, y, z, text) if text is not None else (x, y, z)
    idx = np.random.RandomState(42).choice(n, size=max_points, replace=False)
    if text is not None:
        import numpy as _np

        text = _np.array(text)[idx]
        return x[idx], y[idx], z[idx], text
    return x[idx], y[idx], z[idx]


def _as_plotly_obj(fig: go.Figure) -> dict:
    """
    Always return a Python dict suitable for FastAPI/JSON responses.
    """
    try:
        return fig.to_plotly_json()
    except Exception:
        # Very old Plotly fallback (unlikely in your env)
        import json

        return json.loads(pio.to_json(fig))


# =============================================================================
# STARS
# =============================================================================
@lru_cache(maxsize=8)
def stars_hr_figure() -> dict:
    try:
        path = csv_path("stars", "stars.csv")
    except FileNotFoundError:
        return _as_plotly_obj(_stars_mock())

    df = _safe_read_csv(path)
    if df is None or df.empty:
        return _as_plotly_obj(_stars_mock())

    temp_col = _first_col(df, ["Temperature (K)", "temperature", "teff"])
    rad_col = _first_col(df, ["Radius(R/Ro)", "radius", "rad_rsun"])
    lum_col = _first_col(df, ["Luminosity(L/Lo)", "luminosity", "l_lsun"])
    name_col = _first_col(df, ["name", "star_name", "id"])

    if temp_col is None or rad_col is None:
        return _as_plotly_obj(_stars_mock())

    T = pd.to_numeric(temp_col, errors="coerce")
    R = pd.to_numeric(rad_col, errors="coerce")
    mask = T.notna() & R.notna()
    T, R = T[mask].values, R[mask].values
    if len(T) < 5:
        return _as_plotly_obj(_stars_mock())

    # If luminosity exists and > 0, use it. Otherwise Stefan–Boltzmann from R & T.
    if lum_col is not None:
        L = pd.to_numeric(lum_col, errors="coerce").loc[mask]
        mask_L = L > 0
        T, R, L = T[mask_L.values], R[mask_L.values], L[mask_L].values
        if len(L) < 5:
            return _as_plotly_obj(_stars_mock())
        logL = np.log10(L)
    else:
        T_SUN = 5778.0
        logL = np.log10((R ** 2) * ((T / T_SUN) ** 4))

    hovertext = None
    if name_col is not None:
        nm = name_col.loc[mask]
        if lum_col is not None:
            nm = nm.loc[mask_L]
        nm = nm.values
        if len(nm) == len(T):
            hovertext = nm

    if hovertext is not None:
        T, logL, _z, hovertext = _downsample_xyz(
            T, logL, np.zeros_like(T), 6000, hovertext
        )
    else:
        T, logL = _downsample_xy(T, logL, 6000)

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=T.tolist(),
            y=logL.tolist(),
            mode="markers",
            name="Stars",
            opacity=0.75,
            marker=dict(size=6),
            text=(hovertext.tolist() if hasattr(hovertext, "tolist") else hovertext),
            hovertemplate="Teff: %{x:.0f} K<br>logL: %{y:.2f}<br>%{text}"
            if hovertext is not None
            else "Teff: %{x:.0f} K<br>logL: %{y:.2f}",
        )
    )
    fig.update_layout(
        xaxis_title="Effective Temperature (K)",
        yaxis_title="log₁₀(L/L☉)",
        xaxis=dict(autorange="reversed"),
        margin=dict(t=20, r=10, b=50, l=60),
    )
    return _as_plotly_obj(fig)


def _stars_mock() -> go.Figure:
    N = 220
    T = 2500 + np.random.rand(N) * 20000
    R = 0.3 + np.random.rand(N) * 10
    logL = np.log10((R ** 2) * ((T / 5778.0) ** 4))
    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=T, y=logL, mode="markers", name="Catalog (mock)", opacity=0.75
        )
    )
    fig.update_layout(
        xaxis_title="Effective Temperature (K)",
        yaxis_title="log₁₀(L/L☉)",
        xaxis=dict(autorange="reversed"),
    )
    return fig


# =============================================================================
# WAVES
# =============================================================================
@lru_cache(maxsize=8)
def waves_pca_figure() -> dict:
    try:
        path = csv_path("gw_events", "events.csv")
    except FileNotFoundError:
        return _as_plotly_obj(_waves_mock())

    df = _safe_read_csv(path)
    if df is None or df.empty:
        return _as_plotly_obj(_waves_mock())

    aliases = {
        "chirp": ["chirp_mass_source", "chirp_mass", "m_chirp"],
        "snr": ["network_matched_filter_snr", "snr"],
        "z": ["redshift", "z"],
        "mtot": ["total_mass_source", "total_mass"],
    }

    cols = {}
    for k, names in aliases.items():
        c = _first_col(df, names)
        if c is not None:
            cols[k] = pd.to_numeric(c, errors="coerce")

    if len(cols) < 2:
        return _as_plotly_obj(_waves_mock())

    X = pd.concat([v for v in cols.values()], axis=1).dropna()
    if len(X) < 5:
        return _as_plotly_obj(_waves_mock())

    Xn = (X - X.mean()) / (X.std(ddof=0) + 1e-9)
    pts = PCA(n_components=2).fit_transform(Xn.values)

    dfX = df.loc[X.index]
    color_col = _first_col(dfX, ["p_astro", "snr", "class"])
    name_col = _first_col(dfX, ["name", "event", "shortname", "id"])

    marker_kwargs = {"size": 7, "opacity": 0.85}
    if color_col is not None:
        color_vals = (
            pd.to_numeric(color_col, errors="coerce").fillna(0).astype(float).tolist()
        )
        marker_kwargs["color"] = color_vals

    text = name_col.astype(str).fillna("").tolist() if name_col is not None else None
    hovertemplate = "PC1: %{x:.2f}<br>PC2: %{y:.2f}" + ("<br>%{text}" if text else "")

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=pts[:, 0].tolist(),
            y=pts[:, 1].tolist(),
            mode="markers",
            marker=marker_kwargs,
            name="GW events",
            text=text,
            hovertemplate=hovertemplate,
        )
    )
    fig.update_layout(xaxis_title="PC1", yaxis_title="PC2")
    return _as_plotly_obj(fig)


def _waves_mock() -> go.Figure:
    N, K = 180, 3
    pts = []
    centers = [(-2, -1), (0.5, 1.5), (2.5, -0.5)]
    for k, (cx, cy) in enumerate(centers):
        for _ in range(N // K):
            pts.append([np.random.normal(cx, 0.6), np.random.normal(cy, 0.6), k])
    pts = np.array(pts)
    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=pts[:, 0],
            y=pts[:, 1],
            mode="markers",
            marker=dict(color=pts[:, 2], opacity=0.8, size=7),
            name="GW events (mock)",
        )
    )
    fig.update_layout(xaxis_title="PC1 (mock)", yaxis_title="PC2 (mock)")
    return fig


# =============================================================================
# WORLDS
# =============================================================================
@lru_cache(maxsize=8)
def worlds_3d_figure() -> dict:
    try:
        path = csv_path("exoplanets", "phl_exoplanet_catalog_2019.csv")
    except FileNotFoundError:
        return _as_plotly_obj(_worlds_mock())

    df = _safe_read_csv(path)
    if df is None or df.empty:
        return _as_plotly_obj(_worlds_mock())

    r = _first_col(df, ["P_RADIUS", "p_radius", "radius"])
    m = _first_col(df, ["P_MASS", "p_mass", "mass"])
    t = _first_col(df, ["P_TEMP_EQUIL", "p_temp_equil", "teq"])
    name = _first_col(df, ["P_NAME", "name", "planet_name", "id"])

    if r is None or m is None or t is None:
        return _as_plotly_obj(_worlds_mock())

    R = pd.to_numeric(r, errors="coerce")
    M = pd.to_numeric(m, errors="coerce")
    T = pd.to_numeric(t, errors="coerce")
    mask = R.notna() & M.notna() & T.notna()
    R, M, T = R[mask].values, M[mask].values, T[mask].values
    text = name.loc[mask].astype(str).fillna("").tolist() if name is not None else None

    if len(R) < 5:
        return _as_plotly_obj(_worlds_mock())

    # Optional light downsampling for very dense catalogs
    if len(R) > 8000:
        R, M, T, text = _downsample_xyz(R, M, T, 8000, text)

    fig = go.Figure()
    fig.add_trace(
        go.Scatter3d(
            x=R.tolist(),
            y=M.tolist(),
            z=T.tolist(),
            mode="markers",
            opacity=0.75,
            name="Exoplanets",
            marker=dict(size=3),
            text=text,
            hovertemplate=(
                "R: %{x:.2f} R⊕<br>M: %{y:.2f} M⊕<br>T_eq: %{z:.0f} K<br>%{text}"
                if text
                else "R: %{x:.2f} R⊕<br>M: %{y:.2f} M⊕<br>T_eq: %{z:.0f} K"
            ),
        )
    )
    fig.update_layout(
        scene=dict(
            xaxis_title="Radius (R⊕)",
            yaxis_title="Mass (M⊕)",
            zaxis_title="Equilibrium Temp (K)",
        ),
        margin=dict(t=20, r=10, b=20, l=10),
    )
    return _as_plotly_obj(fig)


def _worlds_mock() -> go.Figure:
    N = 140
    r = 0.5 + np.random.rand(N) * 3
    m = 0.3 + np.random.rand(N) * 5
    t = 150 + np.random.rand(N) * 700
    fig = go.Figure()
    fig.add_trace(
        go.Scatter3d(
            x=r, y=m, z=t, mode="markers", opacity=0.75, name="Exoplanets (mock)", marker=dict(size=3)
        )
    )
    fig.update_layout(
        scene=dict(
            xaxis_title="Radius (R⊕)",
            yaxis_title="Mass (M⊕)",
            zaxis_title="Temp (K)",
        )
    )
    return fig
