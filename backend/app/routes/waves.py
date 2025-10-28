
from typing import Optional
from app.src.figures import waves_pca_figure
import math
from app.src.tables import read_table_preview
from app.src.model_registry import try_load

from fastapi import APIRouter
from pydantic import BaseModel
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.cluster import KMeans
import plotly.express as px
import plotly.io as pio

from app.src.tables import read_table_preview   # you already use this
from app.src.paths import csv_path

router = APIRouter(prefix="/api/waves", tags=["waves"])

# -------------------------- Schema for prediction --------------------------
class WavesPredictRequest(BaseModel):
    chirp_mass: float
    mass_ratio: float
    snr: float

class PCARequest(BaseModel):
    features: list[str]            # e.g. ["chirp_mass_source","snr","redshift","p_astro"]
    n_clusters: int = 3            # optional KMeans on PCA space


# -------------------------- Data visualization -----------------------------
@router.get("/data")
def waves_data():
    """
    Returns the gravitational wave PCA visualization.
    Figure is already Plotly JSON-encoded (safe for FastAPI).
    """
    return {"ok": True, "figure": waves_pca_figure()}


# -------------------------- Prediction endpoint ----------------------------
@router.post("/predict")
def predict_wave(req: WavesPredictRequest):
    clf = try_load("waves_classifier.joblib")
    reg = try_load("waves_regressor.joblib")
    scaler = try_load("waves_scaler.joblib")

    # IMPORTANT: match training feature order
    feats = [[req.chirp_mass, req.mass_ratio, req.snr]]
    note_parts = []

    if scaler is not None:
        try:
            feats = scaler.transform(feats)
        except Exception as e:
            note_parts.append(f"Scaler failed: {e}")

    conf = None
    dist = None

    if clf is not None:
        try:
            # binary classifier: use P(class=1)
            conf = float(clf.predict_proba(feats)[0, 1])
        except Exception as e:
            note_parts.append(f"Classifier failed: {e}")

    if reg is not None:
        try:
            dist = float(reg.predict(feats)[0])
        except Exception as e:
            note_parts.append(f"Regressor failed: {e}")

    # --- fallbacks if any piece missing ---
    if conf is None:
        # heuristic: higher SNR → higher confidence
        conf = max(0.0, min(1.0, req.snr / 50.0))
        note_parts.append("Heuristic confidence fallback")
    if dist is None:
        # toy distance heuristic
        dist = 500 + req.chirp_mass * 2.3 - req.snr * 10
        note_parts.append("Heuristic distance fallback")

    label = "Confident Detection" if conf > 0.6 else "Marginal Detection"

    return {
        "predicted_luminosity_distance": round(dist, 2),
        "confidence_class": label,
        "confidence_probability": round(conf, 3),
        "note": " | ".join(note_parts) if note_parts else "Model OK",
    }


# -------------------------- UI schema metadata -----------------------------
@router.get("/schema")
def waves_schema():
    return {
        "name": "waves",
        "title": "Ripples in Spacetime",
        "predict_endpoint": "/api/waves/predict",
        "fields": [
            {
                "key": "chirp_mass",
                "label": "Chirp Mass (M☉)",
                "type": "number",
                "min": 1, "max": 100, "step": 0.1,
                "default": 30,
                "help": "Effective binary mass parameter of the merger."
            },
            {
                "key": "mass_ratio",
                "label": "Mass Ratio (m₂/m₁)",
                "type": "number",
                "min": 0.1, "max": 1.0, "step": 0.01,
                "default": 0.8,
                "help": "Ratio of the smaller mass to the larger mass."
            },
            {
                "key": "snr",
                "label": "Signal-to-Noise Ratio (SNR)",
                "type": "number",
                "min": 1, "max": 100, "step": 0.5,
                "default": 20,
                "help": "Measured signal-to-noise ratio for the event."
            }
        ]
    }

@router.post("/pca")
def waves_pca(req: PCARequest):
    # Load the same events table used elsewhere
    path = csv_path("gw_events", "events.csv")
    df = pd.read_csv(path)

    feats = [f for f in req.features if f in df.columns]
    if len(feats) < 2:
        return {"ok": False, "error": "Select at least 2 valid numeric features.", "figure": pio.to_json(px.scatter(title="Select 2+ features"))}

    sub = df[feats].apply(pd.to_numeric, errors="coerce").dropna()
    if sub.empty or len(sub) < 3:
        return {"ok": False, "error": "Not enough rows after cleaning.", "figure": pio.to_json(px.scatter(title="No rows after cleaning"))}

    # standardize
    X = (sub - sub.mean()) / (sub.std(ddof=0) + 1e-9)
    pca = PCA(n_components=2, random_state=42)
    X2 = pca.fit_transform(X.values)

    # optional kmeans in PCA space
    clusters = None
    if req.n_clusters and req.n_clusters > 1:
        km = KMeans(n_clusters=req.n_clusters, random_state=42, n_init="auto")
        clusters = km.fit_predict(X2)

    # build plotting frame + some useful hovers
    out = pd.DataFrame({"PC1": X2[:, 0], "PC2": X2[:, 1]}, index=sub.index)
    for col in ["name", "chirp_mass_source", "snr", "catalog"]:
        if col in df.columns:
            out[col] = df.loc[out.index, col]

    color = out["catalog"] if "catalog" in out.columns else None
    if clusters is not None:
        color = pd.Series(clusters, index=out.index, dtype="int").astype(str)

    fig = px.scatter(
        out, x="PC1", y="PC2",
        color=color,
        hover_name=("name" if "name" in out.columns else None),
        hover_data={c: True for c in ["chirp_mass_source", "snr", "catalog"] if c in out.columns},
        title=f"PCA of Selected Features ({', '.join(feats)})"
    )
    fig.update_layout(template="plotly_dark")

    return {"ok": True, "figure": pio.to_json(fig)}


# -------------------------- CSV table preview ------------------------------
@router.get("/table")
def waves_table():
    # this must match: data/gw_events/events.csv
    return read_table_preview(["gw_events", "events.csv"])