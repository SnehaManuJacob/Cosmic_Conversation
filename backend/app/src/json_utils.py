# backend/app/src/json_utils.py
import math
from typing import Any
import numpy as np
import pandas as pd

def to_json_safe(obj: Any):
    """
    Recursively convert numpy/pandas/NaN/Inf inside Plotly dicts, tables, etc.
    Returns only JSON-safe types (dict, list, str, int, float, bool, None).
    """
    # None / primitives
    if obj is None or isinstance(obj, (str, int, bool)):
        return obj

    # float with NaN/Inf fix
    if isinstance(obj, float):
        if math.isfinite(obj):
            return obj
        return None

    # numpy scalar
    if isinstance(obj, np.generic):
        py = obj.item()
        return to_json_safe(py)

    # numpy array
    if isinstance(obj, np.ndarray):
        return [to_json_safe(x) for x in obj.tolist()]

    # pandas NA
    if obj is pd.NA:
        return None

    # pandas Timestamp/Timedelta (stringify)
    if isinstance(obj, (pd.Timestamp, pd.Timedelta)):
        return obj.isoformat()

    # dict-like
    if isinstance(obj, dict):
        return {str(k): to_json_safe(v) for k, v in obj.items()}

    # list/tuple
    if isinstance(obj, (list, tuple)):
        return [to_json_safe(x) for x in obj]

    # anything else → try str as last resort
    return str(obj)