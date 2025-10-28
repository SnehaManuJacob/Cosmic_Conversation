# app/src/paths.py
from pathlib import Path
import os

APP_DIR = Path(__file__).resolve().parent  # .../backend/app/src

def _detect_repo_root(start: Path) -> Path:
    """Walk upwards to find a directory that contains 'data/'. 
    If 'backend/' is found and its parent has 'data/', use that parent.
    Fallback to 3-levels-up if available."""
    for base in [start, *start.parents]:
        # 1) <base>/data
        if (base / "data").is_dir():
            return base
        # 2) <base> == backend and parent has data
        if base.name == "backend" and (base.parent / "data").is_dir():
            return base.parent
    # 3) conservative fallback (src -> app -> backend -> <repo>)
    try:
        return start.parents[3]
    except Exception:
        return start

REPO_ROOT = _detect_repo_root(APP_DIR)

# default data folder: <repo>/data
DEFAULT_DATA_DIR = REPO_ROOT / "data"

# allow override via DATA_DIR (absolute or relative to repo root)
env_dir = os.getenv("DATA_DIR")
if env_dir:
    p = Path(env_dir)
    DATA_DIR = (p if p.is_absolute() else (REPO_ROOT / p)).resolve()
else:
    DATA_DIR = DEFAULT_DATA_DIR

def csv_path(*parts: str) -> Path:
    """
    Join parts under DATA_DIR and ensure the file exists.
    Usage: csv_path("gw_events", "events.csv") -> <DATA_DIR>/gw_events/events.csv
    """
    p = DATA_DIR.joinpath(*parts)
    # DEBUG: uncomment if needed
    # print(f"[csv_path] DATA_DIR={DATA_DIR}  resolved={p}")
    if not p.exists():
        raise FileNotFoundError(f"Data file not found: {p}")
    return p