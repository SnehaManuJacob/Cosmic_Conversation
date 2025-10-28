from pydantic import BaseModel
from typing import Optional
from app.src.figures import stars_hr_figure
from app.src.model_registry import try_load
import numpy as np
from fastapi import APIRouter
from app.src.tables import read_table_preview
router = APIRouter(prefix="/api/stars", tags=["stars"])

# -------------------------- Schema for prediction --------------------------
class StarsPredictRequest(BaseModel):
    temperature: float
    radius: float
    magnitude: Optional[float] = None


# -------------------------- Data visualization -----------------------------
@router.get("/data")
def stars_data():
    """
    Returns the Hertzsprung–Russell diagram (HR plot).
    The figure is already JSON-encoded via Plotly (safe for FastAPI).
    """
    return {"ok": True, "figure": stars_hr_figure()}


# -------------------------- Prediction endpoint ----------------------------
@router.post("/predict")
def predict_star(req: StarsPredictRequest):
    """
    Optional artifacts:
      - stars_model.joblib   (classifier or regressor)
      - stars_scaler.joblib  (optional)
    Fall back to Stefan–Boltzmann estimate + heuristic spectral class.
    """
    model = try_load("stars_model.joblib")
    scaler = try_load("stars_scaler.joblib")

    feats = np.array([[req.temperature, req.radius, req.magnitude if req.magnitude is not None else 0.0]])

    note_parts = []

    if scaler is not None:
        try:
            feats_scaled = scaler.transform(feats)
        except Exception as e:
            feats_scaled = feats
            note_parts.append(f"Scaler failed; raw inputs used ({e})")
    else:
        feats_scaled = feats
        note_parts.append("Scaler missing; raw inputs used")

    predicted_class = None
    predicted_score = None
    predicted_log_l = None

    if model is not None:
        try:
            if hasattr(model, "predict_proba"):
                predicted_score = float(model.predict_proba(feats_scaled)[0, 1])
            pred = model.predict(feats_scaled)[0]
            if isinstance(pred, (int, np.integer, float, np.floating)):
                predicted_log_l = float(pred) if predicted_score is None else None
                predicted_class = None
            else:
                predicted_class = str(pred)
        except Exception as e:
            note_parts.append(f"Model failed ({e})")

    # Fallback physics for luminosity
    if predicted_log_l is None:
        T_SUN = 5778.0
        lum_phys = (req.radius ** 2) * ((req.temperature / T_SUN) ** 4)
        predicted_log_l = float(round(lum_phys, 3))
        note_parts.append("Physics luminosity fallback")

    # Fallback spectral class by temperature
    if predicted_class is None:
        if req.temperature > 10000:
            predicted_class = "Blue Giant"
        elif req.temperature > 7500:
            predicted_class = "White Star"
        elif req.temperature > 5500:
            predicted_class = "Yellow Dwarf"
        elif req.temperature > 3500:
            predicted_class = "Orange Dwarf"
        else:
            predicted_class = "Red Dwarf"
        note_parts.append("Heuristic class fallback")

    note = " | ".join(note_parts) if note_parts else "Model OK"

    return {
        "predicted_star_type": predicted_class,
        "estimated_log_luminosity": predicted_log_l,
        "model_score": (round(predicted_score, 4) if predicted_score is not None else None),
        "note": note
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
    """
    Return a preview of the stars dataset.
    Reads from repo root /data/stars/stars.csv
    """
    return read_table_preview(["stars", "stars.csv"])