"""Parse uploaded review files. Content is only ever read as data: never evaluated."""
from __future__ import annotations

import io
import json

import pandas as pd

from .config import MAX_ROWS, MAX_TEXT_CHARS

ALLOWED = {".csv", ".xlsx", ".json", ".txt"}
TEXT_COLUMNS = ["review", "review_text", "text", "text_", "content", "body", "comment", "reviews"]
DATE_COLUMNS = ["date", "review_date", "timestamp", "created_at", "time", "datetime"]


class UploadError(ValueError):
    pass


def _decode(raw: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise UploadError("Could not decode file as text.")


def _frame(ext: str, raw: bytes) -> pd.DataFrame:
    if ext == ".csv":
        return pd.read_csv(io.StringIO(_decode(raw)), dtype=str, keep_default_na=False,
                           on_bad_lines="skip", nrows=MAX_ROWS + 1)
    if ext == ".xlsx":
        if not raw.startswith(b"PK"):
            raise UploadError("Not a valid .xlsx file.")
        return pd.read_excel(io.BytesIO(raw), dtype=str, engine="openpyxl",
                             nrows=MAX_ROWS + 1).fillna("")
    if ext == ".json":
        data = json.loads(_decode(raw))
        if isinstance(data, dict):  # {"reviews": [...]} or similar single-list wrapper
            lists = [v for v in data.values() if isinstance(v, list)]
            if not lists:
                raise UploadError("JSON must be a list of reviews or contain one.")
            data = lists[0]
        if not isinstance(data, list):
            raise UploadError("JSON must be a list of reviews.")
        rows = [{"review": r} if isinstance(r, str) else r for r in data[:MAX_ROWS + 1]]
        if not all(isinstance(r, dict) for r in rows):
            raise UploadError("JSON items must be strings or objects.")
        return pd.DataFrame(rows).astype(str)
    lines = [ln.strip() for ln in _decode(raw).splitlines() if ln.strip()]
    return pd.DataFrame({"review": lines[:MAX_ROWS + 1]})


def pick_column(df: pd.DataFrame, preferred: str | None, names: list[str]) -> str | None:
    if preferred:
        if preferred not in df.columns:
            raise UploadError(f"Column '{preferred}' not found. Columns: {', '.join(map(str, df.columns))}")
        return preferred
    lower = {str(c).lower().strip(): c for c in df.columns}
    for n in names:
        if n in lower:
            return lower[n]
    return None


def parse_upload(filename: str, raw: bytes, text_column: str | None = None) -> dict:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED:
        raise UploadError(f"Unsupported file type '{ext or 'none'}'. Use CSV, XLSX, JSON or TXT.")
    try:
        df = _frame(ext, raw)
    except UploadError:
        raise
    except Exception as e:  # malformed file: report, never crash
        raise UploadError(f"Could not read {ext} file: {type(e).__name__}") from None
    if df.empty:
        raise UploadError("The file contains no rows.")
    if len(df) > MAX_ROWS:
        raise UploadError(f"Too many rows: the limit is {MAX_ROWS}.")
    col = pick_column(df, text_column, TEXT_COLUMNS)
    if col is None:  # fall back to the string column with the longest average text
        col = max(df.columns, key=lambda c: df[c].astype(str).str.len().mean())
    date_col = pick_column(df, None, DATE_COLUMNS)
    texts = df[col].astype(str).str.strip().str.slice(0, MAX_TEXT_CHARS)
    keep = texts.str.len() > 0
    dates = None
    if date_col is not None:
        parsed = pd.to_datetime(df[date_col], errors="coerce", utc=True)
        dates = [d.isoformat() if pd.notna(d) else None for d in parsed[keep]]
    if not keep.any():
        raise UploadError(f"Column '{col}' has no text.")
    return {"texts": texts[keep].tolist(), "dates": dates, "text_column": str(col),
            "date_column": str(date_col) if date_col is not None else None,
            "columns": [str(c) for c in df.columns], "skipped_empty": int((~keep).sum())}
