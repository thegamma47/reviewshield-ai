"""Duplicate / near-duplicate detection and pairwise comparison (TF-IDF cosine)."""
from __future__ import annotations

import re

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .features import FEATURE_LABELS, FEATURE_NAMES, promo_matches, text_features, words

EXACT, NEAR, SIMILAR = 0.999, 0.85, 0.7


def normalize(t: str) -> str:
    return re.sub(r"\W+", " ", t.lower()).strip()


def _char_vectors(texts):
    # Character n-grams catch "slightly modified" copies (typos, swapped words).
    return TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True).fit_transform(
        [normalize(t) for t in texts])


def find_duplicates(texts: list[str], threshold: float = SIMILAR, chunk: int = 500):
    """Return (per_review, groups). per_review[i] = best match info; groups = clusters."""
    n = len(texts)
    if n < 2:
        return {}, []
    X = _char_vectors(texts)
    best = {}
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for s in range(0, n, chunk):  # chunked so memory stays O(chunk * n)
        sims = (X[s:s + chunk] @ X.T).toarray()
        for r in range(sims.shape[0]):
            i = s + r
            sims[r, i] = 0
            hits = np.where(sims[r] >= threshold)[0]
            if len(hits):
                top = float(sims[r, hits].max())
                best[i] = {"similarity": round(top, 4), "count": int(len(hits)),
                           "matches": [int(h) for h in hits[np.argsort(-sims[r, hits])][:5]],
                           "kind": "exact duplicate" if top >= EXACT else
                                   "near-duplicate" if top >= NEAR else "similar wording"}
                for h in hits:
                    if sims[r, h] >= NEAR:
                        parent[find(i)] = find(int(h))
    clusters = {}
    for i in best:
        clusters.setdefault(find(i), []).append(i)
    groups = [sorted(g) for g in clusters.values() if len(g) > 1]
    return best, sorted(groups, key=len, reverse=True)


def _ngrams(ws, n):
    return {" ".join(ws[i:i + n]) for i in range(len(ws) - n + 1)}


def compare(texts: list[str]) -> dict:
    word_tfidf = TfidfVectorizer(ngram_range=(1, 2)).fit_transform(texts)
    char_sim = cosine_similarity(_char_vectors(texts))
    word_sim = cosine_similarity(word_tfidf)
    toks = [words(t) for t in texts]
    pairs = []
    for i in range(len(texts)):
        for j in range(i + 1, len(texts)):
            common = sorted((_ngrams(toks[i], 3) | _ngrams(toks[i], 2)) &
                            (_ngrams(toks[j], 3) | _ngrams(toks[j], 2)), key=len, reverse=True)
            a, b = set(toks[i]), set(toks[j])
            pairs.append({
                "a": i, "b": j,
                "similarity": round(float(max(char_sim[i, j], word_sim[i, j])), 4),
                "word_similarity": round(float(word_sim[i, j]), 4),
                "character_similarity": round(float(char_sim[i, j]), 4),
                "jaccard": round(len(a & b) / max(len(a | b), 1), 4),
                "common_phrases": common[:12],
                "unique_to_a": sorted(a - b)[:15], "unique_to_b": sorted(b - a)[:15],
                "shared_promo": sorted(set(promo_matches(texts[i])) & set(promo_matches(texts[j]))),
            })
    stats = [dict(zip(FEATURE_NAMES, text_features(t))) for t in texts]
    style = [{"feature": f, "label": FEATURE_LABELS[f],
              "values": [round(s[f], 3) for s in stats]} for f in FEATURE_NAMES]
    return {"pairs": pairs, "style": style}
