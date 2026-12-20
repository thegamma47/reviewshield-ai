"""Hand-crafted, human-readable review signals.

Every feature here has a plain-English name so the explanation layer can report
it verbatim. Nothing here is a prediction on its own: the trained model decides
how much each signal matters (see ml/train.py).
"""
from __future__ import annotations

import math
import re
from collections import Counter

import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin

WORD_RE = re.compile(r"[A-Za-z][A-Za-z']*")
SENT_RE = re.compile(r"[^.!?]+[.!?]*")
URL_RE = re.compile(r"(https?://\S+|www\.\S+|\b\S+\.(com|net|org|shop|store|io|co)\b)", re.I)
PHONE_RE = re.compile(r"(\+?\d[\d\s().-]{8,}\d)")
CODE_RE = re.compile(r"\b(code|coupon|promo)\s*[:\-]?\s*[A-Z0-9]{4,}\b", re.I)
EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
SPECIAL_RE = re.compile(r"[^\w\s.,'\"!?;:()-]")

POSITIVE = set("""
amazing awesome best beautiful brilliant excellent exceptional fabulous fantastic flawless
glad good great happy impressed incredible love loved lovely marvelous outstanding perfect
pleased recommend recommended remarkable satisfied spectacular stunning super superb
terrific wonderful wow favorite delighted enjoy enjoyed nice ideal comfortable gorgeous
""".split())
NEGATIVE = set("""
awful bad broken cheap complaint dirty disappointed disappointing disgusting horrible
poor rude terrible unacceptable unhappy useless waste worst worse refund return returned
noisy smelly stained broke defective junk mediocre overpriced annoying problem problems
""".split())
SUPERLATIVES = set("""
best greatest perfect ever absolutely totally completely extremely incredibly
definitely highly truly literally always never everyone everything
""".split())
FIRST_PERSON = {"i", "me", "my", "mine", "myself", "we", "us", "our"}

# Phrases typical of advertising / solicitation rather than product experience.
PROMO_PHRASES = [
    "buy now", "order now", "shop now", "click here", "click the link", "visit our",
    "visit my", "check out my", "use code", "promo code", "coupon", "discount code",
    "limited time", "limited offer", "free shipping", "best price", "lowest price",
    "dm me", "message me", "whatsapp", "telegram", "contact us", "call now",
    "subscribe", "follow me", "follow us", "% off", "sale ends", "act now",
    "money back", "100% guaranteed", "earn money", "work from home", "make money",
]

FEATURE_NAMES = [
    "log_word_count", "avg_word_length", "avg_sentence_length", "sentence_count",
    "exclamation_ratio", "question_ratio", "all_caps_word_ratio", "special_char_ratio",
    "digit_ratio", "lexical_diversity", "top_word_repetition", "repeated_bigram_ratio",
    "repeated_sentence_start", "positive_word_ratio", "negative_word_ratio",
    "superlative_ratio", "first_person_ratio", "promo_phrase_count", "url_count",
    "emoji_count",
]

FEATURE_LABELS = {
    "log_word_count": "Review length",
    "avg_word_length": "Average word length",
    "avg_sentence_length": "Average sentence length",
    "sentence_count": "Number of sentences",
    "exclamation_ratio": "Exclamation marks",
    "question_ratio": "Question marks",
    "all_caps_word_ratio": "Words in ALL CAPS",
    "special_char_ratio": "Unusual special characters",
    "digit_ratio": "Digits in text",
    "lexical_diversity": "Vocabulary variety",
    "top_word_repetition": "Repetition of a single word",
    "repeated_bigram_ratio": "Repeated two-word phrases",
    "repeated_sentence_start": "Sentences starting the same way",
    "positive_word_ratio": "Concentration of positive words",
    "negative_word_ratio": "Concentration of negative words",
    "superlative_ratio": "Superlatives / absolute words",
    "first_person_ratio": "First-person pronouns",
    "promo_phrase_count": "Promotional phrases",
    "url_count": "Links / web addresses",
    "emoji_count": "Emoji",
}


def words(text: str) -> list[str]:
    return [w.lower() for w in WORD_RE.findall(text)]


def promo_matches(text: str) -> list[str]:
    low = text.lower()
    found = [p for p in PROMO_PHRASES if p in low]
    found += [m.group(0) for m in URL_RE.finditer(text)]
    found += [m.group(0) for m in CODE_RE.finditer(text)]
    found += [m.group(0).strip() for m in PHONE_RE.finditer(text)]
    return found


def promo_score(text: str) -> float:
    """Rule-based 0..1 score for advertising content. Not a trained model."""
    low = text.lower()
    phrases = sum(p in low for p in PROMO_PHRASES)
    urls = len(URL_RE.findall(text))
    codes = len(CODE_RE.findall(text))
    phones = len(PHONE_RE.findall(text))
    return min(1.0, 0.25 * phrases + 0.45 * urls + 0.45 * codes + 0.4 * phones)


def text_features(text: str) -> list[float]:
    ws = words(text)
    n = max(len(ws), 1)
    chars = max(len(text), 1)
    sents = [s for s in SENT_RE.findall(text) if s.strip()] or [text]
    counts = Counter(ws)
    bigrams = Counter(zip(ws, ws[1:]))
    starts = Counter(words(s)[0] for s in sents if words(s))
    raw_tokens = text.split()
    low = text.lower()
    return [
        math.log1p(len(ws)),
        sum(map(len, ws)) / n,
        len(ws) / len(sents),
        float(len(sents)),
        text.count("!") / len(sents),
        text.count("?") / len(sents),
        sum(t.isupper() and len(t) > 1 for t in raw_tokens) / max(len(raw_tokens), 1),
        len(SPECIAL_RE.findall(text)) / chars,
        sum(c.isdigit() for c in text) / chars,
        len(counts) / n,
        (counts.most_common(1)[0][1] / n) if counts and n >= 5 else 0.0,
        (sum(c - 1 for c in bigrams.values() if c > 1) / max(len(ws) - 1, 1)),
        (starts.most_common(1)[0][1] / len(sents)) if starts and len(sents) >= 3 else 0.0,
        sum(w in POSITIVE for w in ws) / n,
        sum(w in NEGATIVE for w in ws) / n,
        sum(w in SUPERLATIVES for w in ws) / n,
        sum(w in FIRST_PERSON for w in ws) / n,
        float(sum(p in low for p in PROMO_PHRASES)),
        float(len(URL_RE.findall(text))),
        float(len(EMOJI_RE.findall(text))),
    ]


class TextStats(BaseEstimator, TransformerMixin):
    """sklearn transformer: list of texts -> dense matrix of FEATURE_NAMES."""

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        return np.array([text_features(str(t)) for t in X], dtype=float)

    def get_feature_names_out(self, input_features=None):
        return np.array(FEATURE_NAMES)


def is_low_content(text: str) -> bool:
    """Heuristic for 'irrelevant / no review content': too few real words."""
    ws = words(text)
    return len(ws) < 3 or len(ws) / max(len(text.split()), 1) < 0.4
