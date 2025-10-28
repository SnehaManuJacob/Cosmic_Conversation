# app/src/routers/worlds.py
from pydantic import BaseModel
from typing import Optional, List, Tuple
from fastapi import APIRouter
import numpy as np

from app.src.figures import worlds_3d_figure
from app.src.tables import read_table_preview
from app.src.model_registry import try_load

router = APIRouter(prefix="/api/worlds", tags=["worlds"])


# -------------------------- Schema / Request --------------------------
class WorldsPredictRequest(BaseModel):
    # Core 3 features
    radius: float
    mass: float
    temperature: Optional[float] = 288.0

    # Optional: match your trained 6D stack
    star_mass: Optional[float] = None
    star_radius: Optional[float] = None
    orbital_period: Optional[float] = None

    # Optional alt: free-form extras if you ever change the model
    extras: Optional[List[float]] = None


# -------------------------- helpers -----------------------------------
def _infer_expected_dim(*objs, default_dim: int = 3) -> int:
    for obj in objs:
        if obj is not None and getattr(obj, "n_features_in_", None) is not None:
            return int(obj.n_features_in_)
    return default_dim


def _build_feature_row(
    r: float,
    m: float,
    t: float,
    star_mass: Optional[float],
    star_radius: Optional[float],
    orbital_period: Optional[float],
    extras: Optional[List[float]],
    target_dim: int,
    scaler,
) -> Tuple[np.ndarray, int]:
    """
    Return (row, padded_count). Row is 1 x target_dim in training order:
      [p_radius, p_mass, p_temp_equil, s_mass, s_radius, p_period, ...]
    If target_dim > 3 and some values missing, we pad the *tail* using:
      - provided extras (truncated), then
      - scaler.mean_[3:] if available & length matches, else
      - zeros
    padded_count is the actual number of filled positions.
    """
    base = [r, m, t]
    if target_dim <= 3:
        return np.array(base[:target_dim], dtype=float).reshape(1, -1), 0

    need = target_dim - 3
    provided_tail: List[float] = []

    # First try named optionals in the known order
    named_tail = [star_mass, star_radius, orbital_period]
    for v in named_tail:
        if v is not None:
            provided_tail.append(float(v))

    # Then extras (if still space to fill)
    if extras:
        for v in extras:
            if len(provided_tail) >= need:
                break
            provided_tail.append(float(v))

    # If still short, pad with scaler means (preferred) or zeros
    padded_count = 0
    if len(provided_tail) < need:
        missing = need - len(provided_tail)
        if getattr(scaler, "mean_", None) is not None and len(scaler.mean_) == target_dim:
            provided_tail += list(map(float, scaler.mean_[3:3 + missing]))
        else:
            provided_tail += [0.0] * missing
        padded_count = missing

    row = np.array(base + provided_tail[:need], dtype=float).reshape(1, -1)
    return row, padded_count


# -------------------------- Data viz ----------------------------------
@router.get("/data")
def worlds_data():
    return {"ok": True, "figure": worlds_3d_figure()}


# -------------------------- Predict -----------------------------------
@router.post("/predict")
def predict_world(req: WorldsPredictRequest):
    scaler = try_load("worlds_scaler.joblib")
    model = try_load("worlds_model.joblib")
    kmeans = try_load("worlds_kmeans.joblib")

    expected_dim = _infer_expected_dim(model, scaler, kmeans, default_dim=3)

    t = req.temperature if req.temperature is not None else 288.0
    raw_row, padded_count = _build_feature_row(
        req.radius,
        req.mass,
        t,
        req.star_mass,
        req.star_radius,
        req.orbital_period,
        req.extras,
        expected_dim,
        scaler,
    )

    notes = []

    X = raw_row
    if scaler is not None:
        try:
            X = scaler.transform(raw_row)
        except Exception as e:
            notes.append(f"Scaler.transform failed: {e}")

    habit_score: Optional[float] = None
    cluster_label: Optional[str] = None

    if model is not None:
        try:
            if hasattr(model, "predict_proba"):
                proba = model.predict_proba(X)
                habit_score = float(proba[0, 1])
            else:
                pred = float(model.predict(X)[0])
                habit_score = 1 / (1 + np.exp(-pred)) if pred < 0 or pred > 1 else pred
        except Exception as e:
            notes.append(f"Model failed: {e}")

    if kmeans is not None:
        try:
            cid = int(kmeans.predict(X)[0])
            cluster_label = f"Cluster {cid}"
        except Exception as e:
            notes.append(f"KMeans failed: {e}")

    # Fallback heuristic
    if habit_score is None:
        radius_factor = abs(req.radius - 1)
        mass_factor = abs(req.mass - 1)
        temp_factor = abs(t - 288) / 288
        habit_score = max(0.0, 1.0 - (0.3 * radius_factor + 0.4 * mass_factor + 0.3 * temp_factor))
        notes.append("Heuristic habitability fallback")

    label = cluster_label or ("Habitable Zone Candidate" if habit_score > 0.7 else "Marginally Habitable" if habit_score > 0.4 else "Non-Habitable")

    if padded_count > 0:
        notes.append(f"Padded {padded_count} missing feature(s) (using scaler means)")

    return {
        "habitability_label": label,
        "habitability_score": round(float(habit_score), 3),
        "relative_temperature": round(float(t / 288.0), 3),
        "note": " | ".join(notes) if notes else "Model OK",
    }


# -------------------------- Schema ------------------------------------
@router.get("/schema")
def worlds_schema():
    return {
        "name": "worlds",
        "title": "Other Worlds",
        "predict_endpoint": "/api/worlds/predict",
        "fields": [
            {"key": "radius", "label": "Radius (R⊕)", "type": "number", "min": 0.1, "max": 15, "step": 0.1, "default": 1.0, "help": "Planetary radius in Earth radii."},
            {"key": "mass", "label": "Mass (M⊕)", "type": "number", "min": 0.1, "max": 15, "step": 0.1, "default": 1.0, "help": "Planetary mass in Earth masses."},
            {"key": "temperature", "label": "Equilibrium Temperature (K)", "type": "number", "min": 50, "max": 2000, "step": 10, "default": 288, "help": "Estimated equilibrium temperature of the planet."},
            {"key": "star_mass", "label": "Host Star Mass (M☉)", "type": "number", "min": 0.05, "max": 50, "step": 0.01, "help": "Optional. If empty, the model uses its training-set mean."},
            {"key": "star_radius", "label": "Host Star Radius (R☉)", "type": "number", "min": 0.05, "max": 50, "step": 0.01, "help": "Optional. If empty, the model uses its training-set mean."},
            {"key": "orbital_period", "label": "Orbital Period (days)", "type": "number", "min": 0.1, "max": 50000, "step": 0.1, "help": "Optional. If empty, the model uses its training-set mean."},
        ],
    }


# -------------------------- CSV preview ------------------------------------
@router.get("/table")
def worlds_table():
    return read_table_preview(["exoplanets", "phl_exoplanet_catalog_2019.csv"])
