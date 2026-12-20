"""Inference + explanation. Loads the artifacts written by ml/train.py.

Explanations are exact for the deployed linear models: the log-odds of a review equal
intercept + sum(coef_i * x_i), so each term coef_i * x_i is that feature's true
contribution (this coincides with linear SHAP up to the baseline). For calibrated SVMs
the average coefficient of the calibration folds is used, which is exact for the
decision function and monotone with the probability.
"""
from __future__ import annotations

import json
import re
from functools import cached_property
from pathlib import Path

import joblib
import numpy as np

from .features import (FEATURE_LABELS, FEATURE_NAMES, is_low_content, promo_matches,
                       promo_score, text_features)

MODELS = Path(__file__).resolve().parents[1] / "models"

LABELS = ["Genuine", "Suspicious", "Fake", "Bot-generated", "Promotional spam",
          "Duplicate", "Irrelevant"]
DISCLAIMER = ("This is a statistical estimate from writing patterns, not proof. Genuine "
              "reviews can be flagged and fake ones missed; verify before acting.")


def _linear_parts(clf):
    if hasattr(clf, "coef_"):
        return clf.coef_[0], float(clf.intercept_[0])
    # CalibratedClassifierCV(LinearSVC): average the fold estimators.
    ests = [c.estimator for c in clf.calibrated_classifiers_]
    return (np.mean([e.coef_[0] for e in ests], axis=0),
            float(np.mean([e.intercept_[0] for e in ests])))


class LinearExplainer:
    def __init__(self, pipe):
        self.pipe = pipe
        self.features = pipe.named_steps["features"]
        self.coef, self.intercept = _linear_parts(pipe.named_steps["clf"])
        self.vocab = self.features.transformer_list[0][1].get_feature_names_out()
        self.n_tfidf = len(self.vocab)

    def proba(self, texts):
        return self.pipe.predict_proba(texts)[:, 1]

    def explain(self, text: str, top: int = 6):
        x = self.features.transform([text]).tocsr()
        contrib = x.multiply(self.coef).tocsr()
        idx, vals = contrib.indices, contrib.data
        terms, stats = [], []
        for i, v in zip(idx, vals):
            if i < self.n_tfidf:
                terms.append({"term": str(self.vocab[i]), "weight": float(v)})
            else:
                name = FEATURE_NAMES[i - self.n_tfidf]
                stats.append({"feature": name, "label": FEATURE_LABELS[name], "weight": float(v)})
        terms.sort(key=lambda t: -abs(t["weight"]))
        stats.sort(key=lambda t: -abs(t["weight"]))
        return {
            "toward_fake": [t for t in terms if t["weight"] > 0][:top],
            "toward_genuine": [t for t in terms if t["weight"] < 0][:top],
            "style_signals": [s for s in stats if abs(s["weight"]) > 0.05][:top],
            "intercept": self.intercept,
        }


class Detector:
    def __init__(self, models_dir: Path = MODELS):
        self.dir = models_dir
        self.generated = LinearExplainer(joblib.load(models_dir / "generated.joblib"))
        self.deceptive = LinearExplainer(joblib.load(models_dir / "deceptive.joblib"))

    @cached_property
    def info(self) -> dict:
        return json.loads((self.dir / "metrics.json").read_text())

    @property
    def fake_threshold(self) -> float:
        return self.info["tasks"]["generated"]["fake_threshold"]

    @property
    def deceptive_threshold(self) -> float:
        return self.info["tasks"]["deceptive"]["fake_threshold"]

    def analyze_many(self, texts: list[str], duplicates: dict[int, dict] | None = None,
                     explain: bool = True) -> list[dict]:
        pg = self.generated.proba(texts)
        pd_ = self.deceptive.proba(texts)
        return [self._result(t, float(a), float(b), (duplicates or {}).get(i), explain)
                for i, (t, a, b) in enumerate(zip(texts, pg, pd_))]

    def analyze(self, text: str) -> dict:
        return self.analyze_many([text])[0]

    def _result(self, text, p_gen, p_dec, dup, explain) -> dict:
        promo = promo_score(text)
        low = is_low_content(text)
        dup_sim = dup["similarity"] if dup else 0.0
        # Risk = strongest single piece of evidence. Deception model is down-weighted
        # because it was trained on hotel reviews only (domain shift).
        # Model scores are unreliable on near-empty text, so they don't drive its risk.
        model_risk = 0.0 if low else max(p_gen, 0.7 * p_dec)
        risk = max(model_risk, promo, dup_sim if dup_sim >= 0.85 else 0.0)
        reasons = []

        if dup_sim >= 0.85:
            label = "Duplicate"
        elif promo >= 0.5:
            label = "Promotional spam"
        elif low:
            label = "Irrelevant"
        elif p_gen >= self.fake_threshold:
            label = "Bot-generated"
        elif p_dec >= self.deceptive_threshold:
            label = "Fake"
        elif risk >= 0.5:
            label = "Suspicious"
        else:
            label = "Genuine"

        if low:
            reasons.append("Too little text for the models to judge; their probabilities are not used "
                           "in the risk score (rule-based check).")
        elif p_gen >= 0.5:
            reasons.append(f"Writing pattern resembles computer-generated reviews "
                           f"(model probability {p_gen:.0%}).")
        if p_dec >= 0.5 and not low:
            reasons.append(f"Wording resembles paid deceptive reviews in the hotel-review "
                           f"training data (model probability {p_dec:.0%}).")
        if promo > 0:
            reasons.append("Promotional / advertising content detected (rule-based): "
                           + ", ".join(sorted(set(promo_matches(text)))[:5]) + ".")
        if dup:
            reasons.append(f"{dup['similarity']:.0%} similar to {dup['count']} other review(s) "
                           f"in this batch ({dup['kind']}).")

        expl = self.generated.explain(text) if explain else None
        if expl and p_gen >= 0.5:
            for s in expl["style_signals"][:3]:
                if s["weight"] > 0:
                    reasons.append(f"{s['label']} pushed the score toward computer-generated.")
        if not reasons:
            reasons.append("No strong signals of fake, generated or promotional content.")

        margin = abs(p_gen - 0.5) * 2
        confidence = "High" if margin >= 0.7 else "Medium" if margin >= 0.35 else "Low"
        return {
            "text": text, "label": label, "risk_score": round(risk * 100),
            "fake_probability": round(p_gen, 4), "genuine_probability": round(1 - p_gen, 4),
            "deceptive_probability": round(p_dec, 4), "promo_score": round(promo, 4),
            "confidence": confidence, "reasons": reasons,
            "highlights": self._highlights(text, expl) if explain else [],
            "explanation": expl, "duplicate": dup, "disclaimer": DISCLAIMER,
            "phrases": sorted({m.lower() for m in promo_matches(text)}),
            "signals": dict(zip(FEATURE_NAMES, map(lambda v: round(v, 4), text_features(text)))),
        }

    @staticmethod
    def _highlights(text: str, expl: dict | None) -> list[dict]:
        """Character spans for suspicious terms (model) and promo phrases (rules)."""
        spans = []
        for m in promo_matches(text):
            for hit in re.finditer(re.escape(m), text, re.I):
                spans.append({"start": hit.start(), "end": hit.end(), "source": "rule",
                              "reason": "promotional"})
        for t in (expl or {}).get("toward_fake", [])[:5]:
            pat = r"\b" + r"\W+".join(map(re.escape, t["term"].split())) + r"\b"
            for hit in re.finditer(pat, text, re.I):
                spans.append({"start": hit.start(), "end": hit.end(), "source": "model",
                              "reason": f"+{t['weight']:.2f} toward generated"})
        spans.sort(key=lambda s: (s["start"], -s["end"]))
        out = []
        for s in spans:  # drop overlaps
            if not out or s["start"] >= out[-1]["end"]:
                out.append(s)
        return out
