# app/src/routers/stars.py
from pydantic import BaseModel
from typing import Optional, List
from fastapi import APIRouter
import numpy as np

from app.src.figures import stars_hr_figure
from app.src.tables import read_table_preview
from app.src.model_registry import try_load

router = APIRouter(prefix="/api/stars", tags=["stars"])


# -------------------------- Schema for prediction --------------------------
class StarsPredictRequest(BaseModel):
    # canonical 3 inputs used by the UI
    temperature: float         # K
    radius: float              # R☉
    magnitude: Optional[float] = None  # abs mag (optional)

    # optional extra raw features in case your trained model expects >3 inputs
    extras: Optional[List[float]] = None


# -------------------------- helpers ----------------------------------------
def _infer_expected_dim(*objs, default_dim=3) -> int:
    """Return the first available n_features_in_ among provided sklearn objs."""
    for o in objs:
        n = getattr(o, "n_features_in_", None)
        if n is not None:
            return int(n)
    return default_dim


def _build_row(t: float, r: float, mag: float, extras: Optional[List[float]], target_dim: int, scaler) -> np.ndarray:
    """
    Construct a single input row of length target_dim:
      [temperature, radius, magnitude, (extras... or means/zeros)]
    If target_dim <= 3, we truncate. If >3, we append extras, then pad with
    scaler.mean_ (if length matches) or zeros.
    """
    base = [t, r, mag]
    if target_dim <= 3:
        return np.array(base[:target_dim], dtype=float).reshape(1, -1)

    need = target_dim - 3
    pad: List[float] = []

    if extras and len(extras) > 0:
        pad = list(extras[:need])

    if len(pad) < need:
        remain = need - len(pad)
        if getattr(scaler, "mean_", None) is not None and len(scaler.mean_) == target_dim:
            pad += list(scaler.mean_[3:3 + remain])
        else:
            pad += [0.0] * remain

    return np.array(base + pad, dtype=float).reshape(1, -1)


# -------------------------- Data visualization -----------------------------
@router.get("/data")
def stars_data():
    """Return the Hertzsprung–Russell diagram (Plotly JSON)."""
    return {"ok": True, "figure": stars_hr_figure()}


# -------------------------- Prediction endpoint ----------------------------
@router.post("/predict")
def predict_star(req: StarsPredictRequest):
    """
    Uses trained artifacts if available:
      - stars_scaler.joblib  (optional StandardScaler/Pipeline step)
      - stars_model.joblib   (classifier or regressor)
    If the trained stack expects >3 features, we pad missing ones with the
    scaler mean (neutral post-scaling). You can also send `extras: [...]`.
    Falls back to Stefan–Boltzmann luminosity + heuristic class if needed.
    """
    model = try_load("stars_model.joblib")
    scaler = try_load("stars_scaler.joblib")

    notes: list[str] = []

    # — figure out how wide the model pipeline expects
    expected_dim = _infer_expected_dim(model, scaler, default_dim=3)

    # magnitude default if not provided
    mag = req.magnitude if req.magnitude is not None else 4.83

    # raw (pre-scale) vector
    raw = _build_row(req.temperature, req.radius, float(mag), req.extras, expected_dim, scaler)

    X = raw
    if scaler is not None:
        try:
            X = scaler.transform(raw)
            notes.append("Used scaler")
        except Exception as e:
            notes.append(f"Scaler.transform failed: {e}")
            X = raw
    else:
        notes.append("No scaler (raw features)")

    predicted_class: Optional[str] = None
    predicted_score: Optional[float] = None
    predicted_log_l: Optional[float] = None

    if model is not None:
        try:
            used_model = False

            # Probabilities (if classifier supports it)
            if hasattr(model, "predict_proba"):
                proba = model.predict_proba(X)
                try:
                    predicted_score = float(proba[0, 1])  # binary
                except Exception:
                    predicted_score = float(proba[0].max())  # multi-class
                used_model = True

            pred = model.predict(X)[0]
            used_model = True

            # ---- CLASSIFICATION HANDLING ----
            if hasattr(model, "classes_"):
                classes = getattr(model, "classes_")

                if isinstance(pred, (str, np.str_)):
                    predicted_class = str(pred)
                elif isinstance(pred, (int, np.integer)):
                    idx = int(pred)
                    if 0 <= idx < len(classes):
                        predicted_class = str(classes[idx])
                    else:
                        if "proba" in locals():
                            predicted_class = str(classes[int(proba[0].argmax())])
                        else:
                            predicted_class = f"class_{idx}"
                else:
                    predicted_class = str(pred)

            else:
                # Regressor or unlabeled output → treat numeric as luminosity
                if isinstance(pred, (int, np.integer, float, np.floating)):
                    predicted_log_l = float(pred)
                else:
                    predicted_class = str(pred)

            if used_model:
                notes.append("Used trained model")

        except Exception as e:
            notes.append(f"Model failed: {e}")

    # --- physics fallback for luminosity (Stefan–Boltzmann, relative to Sun) ---
    if predicted_log_l is None:
        T_SUN = 5778.0
        lum_rel = (req.radius ** 2) * ((req.temperature / T_SUN) ** 4)
        predicted_log_l = float(round(lum_rel, 3))
        notes.append("Physics luminosity fallback")

    # --- heuristic spectral class fallback (by temperature) ---
    if predicted_class is None:
        t = req.temperature
        if t > 30000:
            predicted_class = "O-type (hot, blue)"
        elif t > 10000:
            predicted_class = "B/A-type (blue-white)"
        elif t > 7500:
            predicted_class = "F-type (white)"
        elif t > 6000:
            predicted_class = "G-type (yellow)"
        elif t > 5200:
            predicted_class = "K-type (orange)"
        else:
            predicted_class = "M-type (red)"
        notes.append("Heuristic class fallback")

    # let caller know if we padded
    if expected_dim > 3 and not req.extras:
        notes.append(f"Padded {expected_dim - 3} missing feature(s) (using scaler means)")

    return {
        "predicted_star_type": predicted_class,
        "estimated_log_luminosity": predicted_log_l,
        "model_score": (round(predicted_score, 4) if predicted_score is not None else None),
        "note": " | ".join(notes) if notes else "Model OK",
    }

# -------------------------- UI schema metadata -----------------------------
@router.get("/schema")
def stars_schema():
    return {
        "name": "stars",
        "title": "The Light We See",
        "predict_endpoint": "/api/stars/predict",
        "fields": [
            {
                "key": "temperature",
                "label": "Temperature (K)",
                "type": "number",
                "min": 1000, "max": 40000, "step": 10,
                "default": 5800,
                "help": "Effective temperature of the star in Kelvin."
            },
            {
                "key": "radius",
                "label": "Radius (R☉)",
                "type": "number",
                "min": 0.01, "max": 100, "step": 0.01,
                "default": 1.0,
                "help": "Stellar radius in Solar radii."
            },
            {
                "key": "magnitude",
                "label": "Absolute Magnitude (optional)",
                "type": "number",
                "min": -15, "max": 20, "step": 0.01,
                "default": 4.83,
                "required": False,
                "help": "Absolute magnitude (if available)."
            }
        ]
    }


# -------------------------- CSV table preview ------------------------------
@router.get("/table")
def stars_table():
    """Preview of the stars dataset (repo /data/stars/stars.csv)."""
    return read_table_preview(["stars", "stars.csv"])

