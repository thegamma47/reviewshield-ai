import type { Label } from "./api";

// Fixed colour per label (identity follows the entity, never its rank).
export const LABEL_COLORS: Record<Label, string> = {
  Genuine: "var(--c-genuine)",
  Suspicious: "var(--c-suspicious)",
  Fake: "var(--c-fake)",
  "Bot-generated": "var(--c-bot)",
  "Promotional spam": "var(--c-promo)",
  Duplicate: "var(--c-duplicate)",
  Irrelevant: "var(--c-irrelevant)",
};

export const LABELS = Object.keys(LABEL_COLORS) as Label[];

export const LABEL_HELP: Record<Label, string> = {
  Genuine: "No strong signals detected.",
  Suspicious: "Elevated risk, but no single rule or model threshold was crossed.",
  Fake: "Resembles paid deceptive reviews (model trained on hotel reviews).",
  "Bot-generated": "Resembles computer-generated reviews (main model).",
  "Promotional spam": "Advertising content: links, coupon codes, sales phrases (rule-based).",
  Duplicate: "Near-identical to another review in the same batch.",
  Irrelevant: "Too little review content to judge (rule-based).",
};

export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;

export function riskTone(score: number) {
  return score >= 70 ? "High" : score >= 40 ? "Elevated" : "Low";
}
