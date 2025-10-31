from typing import Optional, List, Dict, Any
from fastapi import APIRouter
from pydantic import BaseModel, Extra
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.cluster import KMeans
import plotly.express as px
import plotly.io as pio

from app.src.figures import waves_pca_figure
from app.src.tables import read_table_preview
from app.src.model_registry import try_load
from app.src.paths import csv_path

router = APIRouter(prefix="/api/waves", tags=["waves"])

# --------------------------------------------------------------------
# If set to a list, UI fields are forced to that list.
# If set to None, fields are inferred from the trained scaler/model.
FORCE_FIELDS: Optional[List[str]] = None

# Fallback order if scaler doesn’t expose names (kept for safety)
DEFAULT_TRAIN_FEATURES: List[str] = ["chirp_mass", "mass_ratio", "snr"]

# UI labels/hints
FIELD_HINTS: Dict[str, Dict[str, Any]] = {
    "chirp_mass": {
        "label": "Chirp Mass (M☉)", "min": 1, "max": 100, "step": 0.1, "default": 30,
        "help": "Effective binary mass parameter of the merger."
    },
    "mass_ratio": {
        "label": "Mass Ratio (m₂/m₁)", "min": 0.1, "max": 1.0, "step": 0.01, "default": 0.8,
        "help": "Ratio of the smaller mass to the larger mass."
    },
    "snr": {
        "label": "Signal-to-Noise Ratio (SNR)", "min": 1, "max": 100, "step": 0.5, "default": 20,
        "help": "Measured network SNR."
    },
    "chi_eff": {
        "label": "Effective Spin (χ_eff)", "min": -1.0, "max": 1.0, "step": 0.05, "default": 0.0,
        "help": "Mass-weighted spin along the orbital axis."
    },
    "p_astro": {
        "label": "Astrophysical Probability (p_astro)", "min": 0.0, "max": 1.0, "step": 0.01, "default": 0.9,
        "help": "Estimated probability the candidate is astrophysical."
    },
    "redshift": {
        "label": "Redshift (z)", "min": 0.0, "max": 1.5, "step": 0.01, "default": 0.2,
        "help": "Approximate source redshift (correlated with distance)."
    },
}

# -------------------------- Schemas --------------------------
class WavesPredictRequest(BaseModel, extra=Extra.allow):
    chirp_mass: Optional[float] = None
    mass_ratio: Optional[float] = None
    snr: Optional[float] = None
    # extras (e.g., chi_eff, p_astro, redshift) are accepted dynamically

class PCARequest(BaseModel):
    features: list[str]
    n_clusters: int = 3

# -------------------------- Data viz --------------------------
@router.get("/data")
def waves_data():
    """Returns Plotly JSON for the PCA visualization."""
    return {"ok": True, "figure": waves_pca_figure()}

# -------------------------- Helpers --------------------------
def _feature_order_from_scaler(scaler, fallback: List[str]) -> List[str]:
    """Find training feature order from scaler/pipeline if possible."""
    if scaler is None:
        return list(fallback)
    if hasattr(scaler, "feature_names_in_"):
        return list(scaler.feature_names_in_)
    if hasattr(scaler, "named_steps"):
        for step in scaler.named_steps.values():
            if hasattr(step, "feature_names_in_"):
                return list(step.feature_names_in_)
    return list(fallback)

def _build_row_in_order(req: WavesPredictRequest, order: List[str]) -> np.ndarray:
    """Build a 1xN vector from the request in the model’s expected order."""
    req_dict = req.dict()
    values, missing = [], []
    for name in order:
        if name in req_dict and req_dict[name] is not None:
            values.append(float(req_dict[name]))
        elif hasattr(req, name) and getattr(req, name) is not None:
            values.append(float(getattr(req, name)))
        else:
            missing.append(name)
    if missing:
        raise ValueError(f"Missing required feature(s) for the current model: {', '.join(missing)}")
    return np.array(values, dtype=float).reshape(1, -1)

# -------------------------- Prediction --------------------------
@router.post("/predict")
def predict_wave(req: WavesPredictRequest):
    clf = try_load("waves_classifier.joblib")
    reg = try_load("waves_regressor.joblib")
    scaler = try_load("waves_scaler.joblib")

    notes = []
    feature_order = _feature_order_from_scaler(scaler, DEFAULT_TRAIN_FEATURES)

    try:
        X = _build_row_in_order(req, feature_order)
    except ValueError as e:
        return {
            "predicted_luminosity_distance": None,
            "confidence_class": "Unknown",
            "confidence_probability": 0.0,
            "note": f"{e}. Supply these fields or retrain/update feature order.",
        }

    if scaler is not None:
        try:
            # pass as DataFrame to silence sklearn’s feature name warning
            X_df = pd.DataFrame(X, columns=feature_order)
            X = scaler.transform(X_df)
        except Exception as e:
            notes.append(f"Scaler failed: {e}")

    conf = None
    dist = None

    if clf is not None:
        try:
            conf = float(clf.predict_proba(X)[0, 1])
        except Exception as e:
            notes.append(f"Classifier failed: {e}")
    if reg is not None:
        try:
            dist = float(reg.predict(X)[0])
        except Exception as e:
            notes.append(f"Regressor failed: {e}")

    # fallbacks
    req_snr = (req.snr or 0.0)
    req_chirp = (req.chirp_mass or 0.0)

    if conf is None:
        conf = max(0.0, min(1.0, req_snr / 50.0))
        notes.append("Heuristic confidence fallback")
    if dist is None:
        dist = 500 + req_chirp * 2.3 - req_snr * 10
        notes.append("Heuristic distance fallback")

    label = "Confident Detection" if conf > 0.6 else "Marginal Detection"

    return {
        "predicted_luminosity_distance": round(dist, 2) if dist is not None else None,
        "confidence_class": label,
        "confidence_probability": round(conf, 3),
        "note": " | ".join(notes) if notes else "Model OK",
    }

# -------------------------- Dynamic UI schema --------------------------
@router.get("/schema")
def waves_schema():
    """
    UI fields = FORCE_FIELDS (if set) else names from scaler, else fallback.
    """
    scaler = try_load("waves_scaler.joblib")
    model_feats = _feature_order_from_scaler(scaler, DEFAULT_TRAIN_FEATURES)
    feats = list(FORCE_FIELDS) if FORCE_FIELDS else model_feats

    def field_def(key: str) -> Dict[str, Any]:
        meta = FIELD_HINTS.get(key, {})
        return {
            "key": key,
            "label": meta.get("label", key.replace("_", " ").title()),
            "type": "number",
            "min": meta.get("min", 0),
            "max": meta.get("max", 100),
            "step": meta.get("step", 0.1),
            "default": meta.get("default", 0),
            "help": meta.get("help", ""),
        }

    return {
        "name": "waves",
        "title": "Ripples in Spacetime",
        "predict_endpoint": "/api/waves/predict",
        "fields": [field_def(k) for k in feats],
        "model_feature_order": model_feats,
    }

# -------------------------- Debug endpoint --------------------------
@router.get("/debug")
def waves_debug():
    clf = try_load("waves_classifier.joblib")
    reg = try_load("waves_regressor.joblib")
    scaler = try_load("waves_scaler.joblib")
    model_feats = _feature_order_from_scaler(scaler, DEFAULT_TRAIN_FEATURES)
    return {
        "classifier_loaded": clf is not None,
        "regressor_loaded": reg is not None,
        "scaler_loaded": scaler is not None,
        "model_feature_order": model_feats,
        "force_fields": FORCE_FIELDS,
    }

# -------------------------- PCA --------------------------
@router.post("/pca")
def waves_pca(req: PCARequest):
    path = csv_path("gw_events", "events.csv")
    df = pd.read_csv(path)

    feats = [f for f in req.features if f in df.columns]
    if len(feats) < 2:
        return {"ok": False, "error": "Select at least 2 valid numeric features.",
                "figure": pio.to_json(px.scatter(title="Select 2+ features"))}

    sub = df[feats].apply(pd.to_numeric, errors="coerce").dropna()
    if sub.empty or len(sub) < 3:
        return {"ok": False, "error": "Not enough rows after cleaning.",
                "figure": pio.to_json(px.scatter(title="No rows after cleaning"))}

    X = (sub - sub.mean()) / (sub.std(ddof=0) + 1e-9)
    pca = PCA(n_components=2, random_state=42)
    X2 = pca.fit_transform(X.values)

    clusters = None
    if req.n_clusters and req.n_clusters > 1:
        km = KMeans(n_clusters=req.n_clusters, random_state=42, n_init="auto")
        clusters = km.fit_predict(X2)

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

# -------------------------- CSV table preview --------------------------
@router.get("/table")
def waves_table():
    return read_table_preview(["gw_events", "events.csv"])
