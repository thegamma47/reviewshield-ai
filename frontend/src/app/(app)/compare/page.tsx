"use client";

import { GitCompare, Loader2, Plus, X } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorBox, LabelBadge, PageHeader, Section } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, type CompareResult } from "@/lib/api";
import { pct } from "@/lib/labels";

const letter = (i: number) => String.fromCharCode(65 + i);

function Chips({ items, empty = "None" }: { items: string[]; empty?: string }) {
  if (!items.length) return <span className="text-xs text-muted-foreground">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((x) => <span key={x} className="rounded border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px]">{x}</span>)}
    </div>
  );
}

export default function ComparePage() {
  const [texts, setTexts] = useState(["", ""]);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const ready = texts.filter((t) => t.trim()).length >= 2;

  async function run() {
    setLoading(true); setError("");
    try {
      setResult(await api.compare(texts.filter((t) => t.trim())));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const n = result?.analyses.length ?? 0;
  const differing = result?.style
    .map((s) => ({ ...s, spread: Math.max(...s.values) - Math.min(...s.values), max: Math.max(...s.values, 1e-9) }))
    .sort((a, b) => b.spread / b.max - a.spread / a.max);

  return (
    <>
      <PageHeader title="Review comparison"
        description="Compare 2–5 reviews for copied wording, shared phrases and style. High similarity between reviews from different accounts is a common sign of coordinated or templated reviews." />
      <div className="grid gap-3 md:grid-cols-2">
        {texts.map((t, i) => (
          <div key={i} className="relative">
            <span className="absolute top-2 left-3 text-xs font-semibold text-muted-foreground">Review {letter(i)}</span>
            {texts.length > 2 && (
              <button aria-label={`Remove review ${letter(i)}`} onClick={() => setTexts(texts.filter((_, j) => j !== i))}
                className="absolute top-1.5 right-2 rounded p-1 text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button>
            )}
            <Textarea value={t} rows={6} maxLength={5000} aria-label={`Review ${letter(i)}`} className="pt-7 text-sm"
              onChange={(e) => setTexts(texts.map((x, j) => (j === i ? e.target.value : x)))} placeholder="Paste a review…" />
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button onClick={run} disabled={!ready || loading}>{loading ? <Loader2 className="animate-spin" /> : <GitCompare />} Compare</Button>
        {texts.length < 5 && <Button variant="outline" onClick={() => setTexts([...texts, ""])}><Plus /> Add review</Button>}
      </div>

      <div className="mt-8 space-y-6" aria-live="polite">
        {error && <ErrorBox message={error} />}
        {!result && !error && <EmptyState icon={GitCompare} title="Nothing compared yet">Enter at least two reviews.</EmptyState>}
        {result && (
          <>
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(n, 3)}, minmax(0, 1fr))` }}>
              {result.analyses.map((a, i) => (
                <div key={i} className="rounded-xl border bg-card p-4">
                  <p className="text-xs font-semibold text-muted-foreground">Review {letter(i)}</p>
                  <div className="mt-2 flex items-center justify-between"><LabelBadge label={a.label} /><span className="font-mono text-sm tabular-nums">risk {a.risk_score}</span></div>
                  <p className="mt-2 text-xs text-muted-foreground">Fake probability {pct(a.fake_probability, 1)}</p>
                </div>
              ))}
            </div>

            {result.pairs.map((p) => (
              <Section key={`${p.a}-${p.b}`} title={`Review ${letter(p.a)} vs Review ${letter(p.b)}`}
                description="Similarity = max of word-level and character-level TF-IDF cosine."
                action={<span className="text-2xl font-semibold tabular-nums">{pct(p.similarity)}</span>}>
                <div className="grid gap-x-8 gap-y-4 text-sm md:grid-cols-2">
                  <dl className="grid grid-cols-2 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">Word cosine</dt><dd className="font-mono">{pct(p.word_similarity, 1)}</dd>
                    <dt className="text-muted-foreground">Character cosine</dt><dd className="font-mono">{pct(p.character_similarity, 1)}</dd>
                    <dt className="text-muted-foreground">Shared vocabulary (Jaccard)</dt><dd className="font-mono">{pct(p.jaccard, 1)}</dd>
                  </dl>
                  <div><p className="mb-1.5 text-xs font-medium">Common phrases</p><Chips items={p.common_phrases} /></div>
                  <div><p className="mb-1.5 text-xs font-medium">Only in {letter(p.a)}</p><Chips items={p.unique_to_a} /></div>
                  <div><p className="mb-1.5 text-xs font-medium">Only in {letter(p.b)}</p><Chips items={p.unique_to_b} /></div>
                  <div><p className="mb-1.5 text-xs font-medium">Shared suspicious indicators</p><Chips items={p.shared_promo} empty="No shared promotional phrases" /></div>
                </div>
              </Section>
            ))}

            <Section title="Linguistic profile" description="Raw style measurements, ordered by how much the reviews differ.">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 font-medium">Signal</th>
                    {result.analyses.map((_, i) => <th key={i} className="py-2 text-right font-medium">{letter(i)}</th>)}</tr></thead>
                  <tbody>
                    {differing!.map((s) => (
                      <tr key={s.feature} className="border-b last:border-0">
                        <td className="py-1.5">{s.label}</td>
                        {s.values.map((v, i) => <td key={i} className="py-1.5 text-right font-mono tabular-nums">{v.toFixed(3)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </>
        )}
      </div>
    </>
  );
}
