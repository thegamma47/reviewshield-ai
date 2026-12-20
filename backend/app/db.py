"""Opt-in result storage. Nothing is written unless a request sets store=true."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, Integer, String, Text, create_engine, delete, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from .config import DATABASE_URL

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False}
                       if DATABASE_URL.startswith("sqlite") else {})


class Base(DeclarativeBase):
    pass


class Analysis(Base):
    __tablename__ = "analyses"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    analyzed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    review_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    source: Mapped[str] = mapped_column(String(16))
    text: Mapped[str] = mapped_column(Text)
    label: Mapped[str] = mapped_column(String(32), index=True)
    risk_score: Mapped[int] = mapped_column(Integer)
    fake_probability: Mapped[float] = mapped_column(Float)
    duplicate: Mapped[bool] = mapped_column(default=False)
    phrases: Mapped[list] = mapped_column(JSON, default=list)


Base.metadata.create_all(engine)


def save(results: list[dict], source: str, dates: list | None = None) -> None:
    now = datetime.now(timezone.utc)
    with Session(engine) as s:
        for i, r in enumerate(results):
            d = dates[i] if dates else None
            s.add(Analysis(
                analyzed_at=now, review_date=datetime.fromisoformat(d) if d else None,
                source=source, text=r["text"], label=r["label"], risk_score=r["risk_score"],
                fake_probability=r["fake_probability"], duplicate=bool(r.get("duplicate")),
                phrases=r.get("phrases", []),
            ))
        s.commit()


def clear() -> int:
    with Session(engine) as s:
        n = s.execute(delete(Analysis)).rowcount
        s.commit()
        return n


def analytics(start: datetime | None, end: datetime | None) -> dict:
    with Session(engine) as s:
        rows = s.scalars(select(Analysis)).all()
    when = lambda r: (r.review_date or r.analyzed_at).replace(tzinfo=timezone.utc) \
        if (r.review_date or r.analyzed_at).tzinfo is None else (r.review_date or r.analyzed_at)
    rows = [r for r in rows if (not start or when(r) >= start) and (not end or when(r) <= end)]
    n = len(rows)
    labels = Counter(r.label for r in rows)
    flagged = sum(r.label != "Genuine" for r in rows)
    by_day: dict[str, Counter] = {}
    for r in rows:
        by_day.setdefault(when(r).date().isoformat(), Counter())[r.label] += 1
    bins = Counter(min(r.risk_score // 10, 9) for r in rows)
    phrases = Counter(p for r in rows for p in (r.phrases or []))
    return {
        "total": n,
        "labels": dict(labels),
        "flagged_rate": flagged / n if n else 0,
        "genuine_rate": labels["Genuine"] / n if n else 0,
        "suspicious_rate": labels["Suspicious"] / n if n else 0,
        "average_risk": sum(r.risk_score for r in rows) / n if n else 0,
        "duplicates": sum(r.duplicate for r in rows),
        "trend": [{"date": d, **c, "total": sum(c.values())} for d, c in sorted(by_day.items())],
        "risk_distribution": [{"bucket": f"{b * 10}-{b * 10 + 9 if b < 9 else 100}",
                               "count": bins.get(b, 0)} for b in range(10)],
        "top_phrases": [{"phrase": p, "count": c} for p, c in phrases.most_common(15)],
        "recent": [{"text": r.text[:200], "label": r.label, "risk_score": r.risk_score,
                    "analyzed_at": r.analyzed_at.isoformat()}
                   for r in sorted(rows, key=lambda r: r.id, reverse=True)[:8]],
    }
