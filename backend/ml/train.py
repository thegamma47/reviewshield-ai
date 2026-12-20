"""Train and evaluate ReviewShield models from the public datasets in data/raw.

Usage:  python -m ml.train        (run from backend/)

Two independent classifiers are trained, because the datasets label different things:
  * generated  - Salminen et al. Fake Reviews Dataset (CC BY 4.0): OR = original human
                 review vs CG = computer-generated fake review. 40k Amazon reviews.
  * deceptive  - Ott et al. Deceptive Opinion Spam v1.4 (CC BY-NC-SA 3.0): truthful vs
                 deceptive (written to order on Mechanical Turk) hotel reviews.
Model selection uses a validation split only; the test split is scored once at the end.
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.decomposition import TruncatedSVD
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss,
                             confusion_matrix, f1_score, precision_recall_curve,
                             precision_score, recall_score, roc_auc_score, roc_curve)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import LinearSVC

from .features import TextStats

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
MODELS = Path(__file__).resolve().parents[1] / "models"
SEED = 42
MODEL_VERSION = "1.0.0"


def load_generated() -> pd.DataFrame:
    df = pd.read_csv(RAW / "fake_reviews_dataset.csv")
    df = df.rename(columns={"text_": "text"})
    df["text"] = df["text"].astype(str).str.strip()
    # Exact duplicate texts could straddle train/test and inflate scores: drop them all.
    df = df[~df["text"].str.lower().duplicated(keep=False)]
    df["y"] = (df["label"] == "CG").astype(int)
    return df.reset_index(drop=True)


def load_deceptive() -> pd.DataFrame:
    rows = []
    for path in (RAW / "op_spam_v1.4").rglob("*.txt"):
        if not path.parent.name.startswith("fold"):
            continue
        rows.append({
            "text": path.read_text(encoding="utf-8", errors="replace").strip(),
            "y": int(path.name.startswith("d_")),
            "fold": int(path.parent.name[-1]),
            "polarity": path.parts[-4].split("_")[0],
        })
    return pd.DataFrame(rows)


def make_features() -> FeatureUnion:
    return FeatureUnion([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=60000,
                                  sublinear_tf=True, strip_accents="unicode")),
        ("stats", Pipeline([("raw", TextStats()), ("scale", StandardScaler())])),
    ])


def metrics(y, p, threshold=0.5) -> dict:
    pred = (p >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {
        "accuracy": accuracy_score(y, pred), "precision": precision_score(y, pred, zero_division=0),
        "recall": recall_score(y, pred), "f1": f1_score(y, pred),
        "roc_auc": roc_auc_score(y, p), "pr_auc": average_precision_score(y, p),
        "brier": brier_score_loss(y, p), "false_positive_rate": fp / max(fp + tn, 1),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "threshold": threshold, "n": int(len(y)),
    }


def curves(y, p, points=60) -> dict:
    fpr, tpr, _ = roc_curve(y, p)
    prec, rec, _ = precision_recall_curve(y, p)
    pick = lambda n: np.unique(np.linspace(0, n - 1, min(points, n)).astype(int))
    i, j = pick(len(fpr)), pick(len(prec))
    return {"roc": [{"fpr": round(float(fpr[k]), 4), "tpr": round(float(tpr[k]), 4)} for k in i],
            "pr": [{"recall": round(float(rec[k]), 4), "precision": round(float(prec[k]), 4)} for k in j]}


def threshold_for_fpr(y, p, max_fpr=0.05) -> float:
    """Lowest threshold whose false-positive rate on (validation) data stays <= max_fpr."""
    fpr, _, thr = roc_curve(y, p)
    ok = thr[fpr <= max_fpr]
    return float(min(max(ok.min(), 0.5), 0.99)) if len(ok) else 0.9


def round_all(d):
    if isinstance(d, dict):
        return {k: round_all(v) for k, v in d.items()}
    if isinstance(d, list):
        return [round_all(v) for v in d]
    return round(float(d), 4) if isinstance(d, (float, np.floating)) else d


def candidates():
    """name -> (factory, needs_dense). Linear models are explained exactly; trees are not."""
    return {
        "logistic_regression": (lambda: LogisticRegression(alpha=0.25, max_iter=3000), False),
        "linear_svm": (lambda: CalibratedClassifierCV(LinearSVC(C=0.3, max_iter=5000), cv=3, method="sigmoid"), False),
        "random_forest": (lambda: RandomForestClassifier(n_estimators=300, min_samples_leaf=2,
                                                         n_jobs=-1, random_state=SEED), True),
        "gradient_boosting": (lambda: HistGradientBoostingClassifier(max_iter=300, learning_rate=0.1,
                                                                     random_state=SEED), True),
    }


def train_task(name, Xtr, ytr, Xva, yva, Xte, yte, model_names):
    feats = make_features()
    t0 = time.time()
    Ftr, Fva, Fte = feats.fit_transform(Xtr), None, None
    Fva, Fte = feats.transform(Xva), feats.transform(Xte)
    svd = None
    results, fitted = {}, {}
    for mname in model_names:
        factory, dense = candidates()[mname]
        A, B, C = Ftr, Fva, Fte
        if dense:  # tree models get a 300-d SVD projection (sparse 60k-d input is impractical)
            svd = svd or TruncatedSVD(300, random_state=SEED).fit(Ftr)
            A, B, C = svd.transform(Ftr), svd.transform(Fva), svd.transform(Fte)
        t = time.time()
        clf = factory().fit(A, ytr)
        pva, pte = clf.predict_proba(B)[:, 1], clf.predict_proba(C)[:, 1]
        results[mname] = {"validation": metrics(yva, pva), "test": metrics(yte, pte),
                          "train_seconds": time.time() - t, "explainable_exactly": not dense}
        fitted[mname] = (clf, pva, pte)
        print(f"[{name}] {mname:20s} val F1={results[mname]['validation']['f1']:.4f} "
              f"test F1={results[mname]['test']['f1']:.4f} ({time.time() - t:.1f}s)")

    # Deploy the best *linear* model by validation F1 so every explanation is exact.
    linear = [m for m in model_names if results[m]["explainable_exactly"]]
    best = max(linear, key=lambda m: results[m]["validation"]["f1"])
    clf, pva, pte = fitted[best]
    thr = threshold_for_fpr(yva, pva)
    pipe = Pipeline([("features", feats), ("clf", clf)])
    out = {
        "task": name, "models": results, "deployed_model": best,
        "best_overall_by_validation_f1": max(model_names, key=lambda m: results[m]["validation"]["f1"]),
        "fake_threshold": thr, "fake_threshold_rule": "lowest threshold with validation FPR <= 5%",
        "test_at_fake_threshold": metrics(yte, pte, thr), "curves": curves(yte, pte),
        "split_sizes": {"train": len(ytr), "validation": len(yva), "test": len(yte)},
        "total_seconds": time.time() - t0,
    }
    return pipe, out


def main():
    MODELS.mkdir(exist_ok=True)
    report = {"model_version": MODEL_VERSION,
              "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "random_seed": SEED, "tasks": {}}

    # 1) computer-generated vs original (main model). Stratify on label x category.
    g = load_generated()
    strat = g["y"].astype(str) + g["category"]
    tr, tmp = train_test_split(g, test_size=0.3, stratify=strat, random_state=SEED)
    va, te = train_test_split(tmp, test_size=0.5, stratify=strat[tmp.index], random_state=SEED)
    pipe, out = train_task("generated", tr.text, tr.y, va.text, va.y, te.text, te.y, list(candidates()))
    out["dataset"] = {"name": "Fake Reviews Dataset (Salminen et al., 2022)", "license": "CC BY 4.0",
                      "source": "https://osf.io/tyue9/", "rows_after_dedup": len(g),
                      "labels": "OR = original human review, CG = computer-generated",
                      "domain": "Amazon product reviews, 10 categories, English"}
    joblib.dump(pipe, MODELS / "generated.joblib", compress=3)
    report["tasks"]["generated"] = out

    # 2) deceptive vs truthful. The corpus ships 5 folds: folds 1-3 train, 4 validation, 5 test.
    d = load_deceptive()
    tr, va, te = d[d.fold <= 3], d[d.fold == 4], d[d.fold == 5]
    pipe, out = train_task("deceptive", tr.text, tr.y, va.text, va.y, te.text, te.y,
                           ["logistic_regression", "linear_svm", "random_forest", "gradient_boosting"])
    out["dataset"] = {"name": "Deceptive Opinion Spam Corpus v1.4 (Ott et al., 2011/2013)",
                      "license": "CC BY-NC-SA 3.0 (non-commercial use only)",
                      "source": "https://myleott.com/op_spam/", "rows": len(d),
                      "labels": "truthful (real guests) vs deceptive (paid Mechanical Turk writers)",
                      "domain": "Hotel reviews, 20 Chicago hotels, English"}
    joblib.dump(pipe, MODELS / "deceptive.joblib", compress=3)
    report["tasks"]["deceptive"] = out

    report = round_all(report)
    (MODELS / "metrics.json").write_text(json.dumps(report, indent=2))
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "model_evaluation.md").write_text(render_report(report), encoding="utf-8")
    print("saved", MODELS)


def render_report(r: dict) -> str:
    out = [f"# ReviewShield model evaluation\n",
           f"Model version {r['model_version']}, trained {r['trained_at']}, seed {r['random_seed']}. "
           "Generated by `python -m ml.train`; every number below comes from that run.\n"]
    for name, t in r["tasks"].items():
        ds = t["dataset"]
        out += [f"\n## Task: {name}\n",
                f"Dataset: {ds['name']} ({ds['license']}), {ds['source']}. {ds['labels']}. {ds['domain']}.\n",
                f"Split sizes: {t['split_sizes']}. Selection on validation; test scored once.\n",
                "\n| Model | Test accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | FPR | Val F1 |",
                "|---|---|---|---|---|---|---|---|---|"]
        for m, res in t["models"].items():
            s = res["test"]
            out.append(f"| {m}{' (deployed)' if m == t['deployed_model'] else ''} | {s['accuracy']:.3f} | "
                       f"{s['precision']:.3f} | {s['recall']:.3f} | {s['f1']:.3f} | {s['roc_auc']:.3f} | "
                       f"{s['pr_auc']:.3f} | {s['false_positive_rate']:.3f} | {res['validation']['f1']:.3f} |")
        a = t["test_at_fake_threshold"]
        cm = a["confusion_matrix"]
        out += [f"\nDeployed: **{t['deployed_model']}** (best linear model on validation F1; linear models "
                f"are deployed so explanations are exact). Best overall on validation: "
                f"{t['best_overall_by_validation_f1']}.\n",
                f"Alert threshold {t['fake_threshold']} ({t['fake_threshold_rule']}). On test at this "
                f"threshold: precision {a['precision']:.3f}, recall {a['recall']:.3f}, "
                f"FPR {a['false_positive_rate']:.3f}, Brier {a['brier']:.3f}.\n",
                f"Confusion matrix (test, at alert threshold): TN {cm['tn']}, FP {cm['fp']}, "
                f"FN {cm['fn']}, TP {cm['tp']}.\n"]
    out += ["\n## Known limitations\n",
            "- The *generated* model learns what GPT-2-era generated text looked like in 2021; newer "
            "LLM output may be missed. Short reviews lean toward 'generated' because review length "
            "is its strongest style feature.",
            "- Generated reviews in that dataset are often truncated and lack spaces after punctuation "
            "(dataset artifacts). The word tokenizer ignores punctuation, but some leakage of style "
            "artifacts cannot be ruled out.",
            "- The *deceptive* model has 1,600 hotel reviews; outside hotels it is a weak signal and is "
            "down-weighted (0.7x) in the risk score. Its dataset is non-commercial only.",
            "- Promotional, duplicate and irrelevant labels are rule/similarity based and have no "
            "labelled evaluation set.",
            "- English only. Probabilities are model estimates, not the probability a review is fake "
            "in the real world, where the share of fakes differs from the balanced training sets."]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    main()
