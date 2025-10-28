import os
import joblib
from functools import lru_cache

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(ROOT, "models")

class ModelNotAvailable(Exception):
    pass

def _resolve(path: str) -> str:
    # allow absolute or relative to models dir
    if os.path.isabs(path):
        return path
    return os.path.join(MODELS_DIR, path)

@lru_cache(maxsize=32)
def load_joblib(path: str):
    full = _resolve(path)
    if not os.path.exists(full):
        raise ModelNotAvailable(f"Model file not found: {full}")
    try:
        return joblib.load(full)
    except Exception as e:
        # Most common: sklearn version mismatch
        raise ModelNotAvailable(f"Failed to load {full}: {e}")

def try_load(path: str):
    try:
        return load_joblib(path)
    except ModelNotAvailable:
        return None