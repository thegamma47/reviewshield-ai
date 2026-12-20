"""ReviewShield AI API.  Run:  uvicorn app.main:app --reload   (from backend/)"""
from __future__ import annotations

import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from functools import lru_cache

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from ml.detector import DISCLAIMER, Detector
from ml.similarity import compare, find_duplicates

from . import db
from .config import (CORS_ORIGINS, MAX_COMPARE, MAX_TEXT_CHARS, MAX_UPLOAD_BYTES,
                     RATE_LIMIT_PER_MINUTE)
from .files import UploadError, parse_upload

app = FastAPI(title="ReviewShield AI", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"],
                   allow_headers=["*"])

_hits: dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    # shortcut: in-memory, per process; use Redis when running several workers.
    if request.url.path.startswith("/api/") and request.method != "OPTIONS":
        ip = request.client.host if request.client else "unknown"
        q, now = _hits[ip], time.monotonic()
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= RATE_LIMIT_PER_MINUTE:
            return JSONResponse({"detail": "Rate limit exceeded. Try again in a minute."}, 429,
                                headers={"Retry-After": "60"})
        q.append(now)
    return await call_next(request)


@lru_cache
def detector() -> Detector:
    return Detector()


def _clean(t: str) -> str:
    t = t.replace("\x00", "").strip()
    if not t:
        raise ValueError("Review text is empty.")
    if len(t) > MAX_TEXT_CHARS:
        raise ValueError(f"Review is longer than {MAX_TEXT_CHARS} characters.")
    return t


class AnalyzeRequest(BaseModel):
    text: str = Field(..., max_length=MAX_TEXT_CHARS * 2)
    store: bool = False

    _v = field_validator("text")(lambda cls, v: _clean(v))


class CompareRequest(BaseModel):
    texts: list[str] = Field(..., min_length=2, max_length=MAX_COMPARE)

    @field_validator("texts")
    @classmethod
    def _texts(cls, v):
        return [_clean(t) for t in v]


@app.get("/api/health")
def health():
    return {"status": "ok", "model_version": detector().info["model_version"]}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    r = detector().analyze(req.text)
    if req.store:
        db.save([r], "single")
    return r


@app.post("/api/bulk")
async def bulk(file: UploadFile = File(...), text_column: str | None = Form(None),
               store: bool = Form(False)):
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File too large: limit is {MAX_UPLOAD_BYTES // 1024 // 1024} MB.")
    try:
        parsed = parse_upload(file.filename or "", raw, text_column or None)
    except UploadError as e:
        raise HTTPException(422, str(e))
    texts = parsed["texts"]
    dups, groups = find_duplicates(texts)
    results = detector().analyze_many(texts, dups, explain=False)
    for i, r in enumerate(results):
        r["id"] = i
        r["date"] = parsed["dates"][i] if parsed["dates"] else None
        for k in ("explanation", "disclaimer", "signals", "highlights"):
            r.pop(k)
    if store:
        db.save(results, "bulk", parsed["dates"])
    n = len(results)
    count = lambda *ls: sum(r["label"] in ls for r in results)
    flagged = n - count("Genuine")
    return {
        "summary": {
            "total": n, "genuine": count("Genuine"), "suspicious": count("Suspicious"),
            "fake": count("Fake", "Bot-generated"), "promotional": count("Promotional spam"),
            "duplicates": count("Duplicate"), "irrelevant": count("Irrelevant"),
            "spam_percentage": round(100 * flagged / n, 2),
            "average_risk": round(sum(r["risk_score"] for r in results) / n, 2),
            "duplicate_groups": len(groups), "skipped_empty": parsed["skipped_empty"],
        },
        "text_column": parsed["text_column"], "date_column": parsed["date_column"],
        "columns": parsed["columns"], "duplicate_groups": groups[:50], "results": results,
        "disclaimer": DISCLAIMER,
    }


@app.post("/api/compare")
def compare_reviews(req: CompareRequest):
    out = compare(req.texts)
    out["analyses"] = [{k: r[k] for k in ("label", "risk_score", "fake_probability", "reasons",
                                           "phrases")}
                       for r in detector().analyze_many(req.texts, explain=False)]
    return out


@app.get("/api/model")
def model_info():
    info = detector().info
    return {**info, "supported_languages": ["English"],
            "risk_score_formula": "100 x max(P(generated), 0.7 x P(deceptive), promo rule score, "
                                  "duplicate similarity if >= 0.85); model terms are omitted for low-content text",
            "label_rules": [
                "Duplicate: >= 85% character n-gram cosine similarity with another review in the batch",
                "Promotional spam: rule score >= 0.5 (links, coupon codes, phone numbers, sales phrases)",
                "Irrelevant: fewer than 3 real words (rule)",
                f"Bot-generated: P(generated) >= {detector().fake_threshold} (model, threshold for <= 5% validation FPR)",
                f"Fake: P(deceptive) >= {detector().deceptive_threshold} (model, same rule)",
                "Suspicious: risk score >= 50 without meeting the rules above",
                "Genuine: none of the above"],
            "terminology": {
                "estimated_probability": "The calibrated model output for this review, e.g. 0.82.",
                "confidence": "How far that probability is from 50/50: High >= 85% or <= 15%, "
                              "Medium >= 67.5% or <= 32.5%, else Low. Not accuracy.",
                "accuracy": "Measured on a held-out test set (see metrics); real-world accuracy "
                            "on other domains is unknown and likely lower."}}


@app.get("/api/analytics")
def analytics(start: datetime | None = Query(None), end: datetime | None = Query(None)):
    utc = lambda d: d.replace(tzinfo=timezone.utc) if d and d.tzinfo is None else d
    return db.analytics(utc(start), utc(end))


@app.delete("/api/history")
def clear_history():
    return {"deleted": db.clear()}
