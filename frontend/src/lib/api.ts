export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export type Label =
  | "Genuine" | "Suspicious" | "Fake" | "Bot-generated"
  | "Promotional spam" | "Duplicate" | "Irrelevant";

export interface Term { term: string; weight: number }
export interface StyleSignal { feature: string; label: string; weight: number }
export interface Highlight { start: number; end: number; source: "rule" | "model"; reason: string }
export interface DuplicateInfo { similarity: number; count: number; matches: number[]; kind: string }

export interface Analysis {
  text: string;
  label: Label;
  risk_score: number;
  fake_probability: number;
  genuine_probability: number;
  deceptive_probability: number;
  promo_score: number;
  confidence: "Low" | "Medium" | "High";
  reasons: string[];
  highlights: Highlight[];
  explanation: { toward_fake: Term[]; toward_genuine: Term[]; style_signals: StyleSignal[]; intercept: number } | null;
  duplicate: DuplicateInfo | null;
  disclaimer: string;
  phrases: string[];
  signals: Record<string, number>;
}

export type BulkRow = Omit<Analysis, "explanation" | "highlights" | "signals" | "disclaimer"> & {
  id: number;
  date: string | null;
};

export interface BulkResult {
  summary: {
    total: number; genuine: number; suspicious: number; fake: number; promotional: number;
    duplicates: number; irrelevant: number; spam_percentage: number; average_risk: number;
    duplicate_groups: number; skipped_empty: number;
  };
  text_column: string;
  date_column: string | null;
  columns: string[];
  duplicate_groups: number[][];
  results: BulkRow[];
  disclaimer: string;
}

export interface ComparePair {
  a: number; b: number; similarity: number; word_similarity: number; character_similarity: number;
  jaccard: number; common_phrases: string[]; unique_to_a: string[]; unique_to_b: string[]; shared_promo: string[];
}
export interface CompareResult {
  pairs: ComparePair[];
  style: { feature: string; label: string; values: number[] }[];
  analyses: Pick<Analysis, "label" | "risk_score" | "fake_probability" | "reasons" | "phrases">[];
}

export interface Analytics {
  total: number;
  labels: Partial<Record<Label, number>>;
  flagged_rate: number;
  genuine_rate: number;
  suspicious_rate: number;
  average_risk: number;
  duplicates: number;
  trend: ({ date: string; total: number } & Partial<Record<Label, number>>)[];
  risk_distribution: { bucket: string; count: number }[];
  top_phrases: { phrase: string; count: number }[];
  recent: { text: string; label: Label; risk_score: number; analyzed_at: string }[];
}

export interface Metrics {
  accuracy: number; precision: number; recall: number; f1: number; roc_auc: number; pr_auc: number;
  brier: number; false_positive_rate: number; threshold: number; n: number;
  confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
}
export interface Task {
  task: string;
  deployed_model: string;
  best_overall_by_validation_f1: string;
  fake_threshold: number;
  fake_threshold_rule: string;
  models: Record<string, { validation: Metrics; test: Metrics; train_seconds: number; explainable_exactly: boolean }>;
  test_at_fake_threshold: Metrics;
  curves: { roc: { fpr: number; tpr: number }[]; pr: { recall: number; precision: number }[] };
  split_sizes: { train: number; validation: number; test: number };
  dataset: { name: string; license: string; source: string; labels: string; domain: string; rows?: number; rows_after_dedup?: number };
}
export interface ModelInfo {
  model_version: string;
  trained_at: string;
  random_seed: number;
  tasks: { generated: Task; deceptive: Task };
  supported_languages: string[];
  risk_score_formula: string;
  label_rules: string[];
  terminology: Record<string, string>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new Error(`Cannot reach the ReviewShield API at ${API_URL}. Is the backend running?`);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const d = body?.detail;
    throw new Error(Array.isArray(d) ? d.map((e: { msg: string }) => e.msg.replace(/^Value error, /, "")).join("; ")
      : d || `Request failed (${res.status})`);
  }
  return body as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export const api = {
  analyze: (text: string, store: boolean) => request<Analysis>("/api/analyze", json({ text, store })),
  bulk: (file: File, store: boolean, textColumn?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("store", String(store));
    if (textColumn) fd.append("text_column", textColumn);
    return request<BulkResult>("/api/bulk", { method: "POST", body: fd });
  },
  compare: (texts: string[]) => request<CompareResult>("/api/compare", json({ texts })),
  model: () => request<ModelInfo>("/api/model"),
  analytics: (start?: string, end?: string) => {
    const q = new URLSearchParams();
    if (start) q.set("start", start);
    if (end) q.set("end", `${end}T23:59:59`);
    return request<Analytics>(`/api/analytics?${q}`);
  },
  clearHistory: () => request<{ deleted: number }>("/api/history", { method: "DELETE" }),
  health: () => request<{ status: string; model_version: string }>("/api/health"),
};
