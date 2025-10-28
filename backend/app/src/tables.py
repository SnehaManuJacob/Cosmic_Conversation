# app/src/tables.py
from pathlib import Path
from typing import Optional, Sequence, Dict, Any, Union, Iterable, List
import pandas as pd
from fastapi import HTTPException
from app.src.paths import csv_path
import csv, io

# =============== Stage 1: fast, obvious read ===================
def _read_csv_simple(path: Union[str, Path]) -> Optional[pd.DataFrame]:
    try:
        # Most well-formed CSVs (like yours) will succeed here.
        return pd.read_csv(
            path,
            encoding="utf-8",
            sep=",",
            header=0,
            engine="python",
            quotechar='"',
            doublequote=True,
            on_bad_lines="skip",
            low_memory=False,
        )
    except TypeError:
        # Older pandas
        try:
            return pd.read_csv(
                path,
                encoding="utf-8",
                sep=",",
                header=0,
                engine="python",
                quotechar='"',
                doublequote=True,
                low_memory=False,
            )
        except Exception:
            return None
    except Exception:
        return None

# =============== Stage 2: sniff + header search =================
def _read_try(path: Union[str, Path], *, enc: str, sep, header_row: int) -> Optional[pd.DataFrame]:
    try:
        return pd.read_csv(
            path,
            encoding=enc,
            sep=sep,
            header=header_row,
            engine="python",
            quotechar='"',
            doublequote=True,
            on_bad_lines="skip",
            low_memory=False,
        )
    except TypeError:
        try:
            return pd.read_csv(
                path,
                encoding=enc,
                sep=sep,
                header=header_row,
                engine="python",
                quotechar='"',
                doublequote=True,
                low_memory=False,
            )
        except Exception:
            return None
    except Exception:
        return None

def _find_header_row(sample_lines: Iterable[str], sep_guess) -> int:
    best_row, best_cols = 0, 0
    for i, line in enumerate(sample_lines):
        seps = [sep_guess] if sep_guess else [",", ";", "\t", "|"]
        for s in seps:
            parts = [p.strip() for p in line.split(s)] if s else [line]
            ncols = len(parts)
            if ncols <= 1:
                continue
            texty = sum(any(ch.isalpha() for ch in p) for p in parts)
            if (ncols >= 2) and (texty >= max(1, ncols // 2)) and ncols > best_cols:
                best_cols, best_row = ncols, i
        if best_cols >= 4:
            break
    return best_row

def _safe_read_csv(path: Union[str, Path]) -> Optional[pd.DataFrame]:
    # Stage 1: simple read first
    df = _read_csv_simple(path)
    if df is not None and not df.empty and len(df.columns) > 1:
        return df

    # Stage 2: sniff delimiter + header search
    try:
        with open(path, "rb") as f:
            raw = f.read(131072)  # 128 KB
        head_text = raw.decode("utf-8", errors="ignore")
    except Exception:
        head_text = ""

    try:
        dialect = csv.Sniffer().sniff(head_text, delimiters=[",", ";", "\t", "|"])
        sep_guess = dialect.delimiter
    except Exception:
        sep_guess = None

    lines = [ln for ln in head_text.splitlines() if ln.strip()][:30]
    header_row = _find_header_row(lines, sep_guess)

    seps = [sep_guess, ",", ";", "\t", "|", None]
    encs = ["utf-8", "utf-8-sig", "latin-1"]
    for enc in encs:
        for sep in seps:
            for hdr in [header_row, 0, 1, 2, 3, 4, 5]:
                df = _read_try(path, enc=enc, sep=sep, header_row=hdr)
                if df is not None and not df.empty and len(df.columns) > 1:
                    return df

    # Stage 3: hard fallback: use csv module to at least build preview & cols
    return None  # The pure-csv fallback is handled in read_table_preview

# =============== Public API helper ==============================
def _read_csv_pure(path: Union[str, Path], n_preview: int = 20):
    """
    Pure csv module fallback:
    Returns (columns: List[str], preview_rows: List[Dict[str,Any]], total_rows: int)
    """
    with open(path, "r", encoding="utf-8", errors="ignore", newline="") as f:
        # Always use comma + quotechar. Your samples are standard comma CSVs.
        reader = csv.reader(f, delimiter=",", quotechar='"', doublequote=True)
        rows: List[List[str]] = []
        for i, r in enumerate(reader):
            rows.append(r)

    if not rows:
        raise ValueError("Empty CSV")

    header = rows[0]
    if not header or len(header) <= 1:
        # try to find a likely header in first few lines
        for i in range(min(10, len(rows))):
            if len(rows[i]) > 1:
                header = rows[i]
                rows = rows[i + 1 :]
                break
        else:
            raise ValueError("Could not locate a valid header row")

    # Build preview as list of dicts
    preview = []
    data_rows = rows
    for r in data_rows[:n_preview]:
        # pad/truncate to header length
        if len(r) < len(header):
            r = r + [""] * (len(header) - len(r))
        elif len(r) > len(header):
            r = r[: len(header)]
        preview.append({header[j]: r[j] for j in range(len(header))})

    total_rows = len(data_rows)
    return header, preview, total_rows

def read_table_preview(rel_parts: Sequence[str], n: int = 20) -> Dict[str, Any]:
    """
    Read a CSV under DATA_DIR and return a preview payload.
    Example: read_table_preview(["gw_events", "events.csv"])
    """
    try:
        path = csv_path(*rel_parts)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))

    df = _safe_read_csv(path)
    if df is not None and not df.empty and len(df.columns) > 1:
        preview = df.head(n).to_dict(orient="records")
        rows = int(len(df))
        cols = list(df.columns)
    else:
        # Pure-csv fallback — still returns good preview/cols/row count
        try:
            cols, preview, rows = _read_csv_pure(path, n_preview=n)
        except Exception as e:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to read CSV: {path} ({e}). "
                       f"Delimiter assumed ',', quote '\"'. If this is wrong, rename with .tsv or adjust loader."
            )

    rel = Path("data").joinpath(*rel_parts)
    return {
        "ok": True,
        "path": str(rel),
        "rows": rows,
        "cols": cols,
        "preview": preview,
    }