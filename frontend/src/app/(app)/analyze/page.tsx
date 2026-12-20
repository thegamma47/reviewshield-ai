"use client";

import { Loader2, ScanText } from "lucide-react";
import { useState } from "react";
import { AnalysisResult } from "@/components/analysis-result";
import { EmptyState, ErrorBox, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, type Analysis } from "@/lib/api";
import { useStoreResults } from "@/lib/settings";

const MAX = 5000;

// Hand-written illustrations of each pattern, not from any dataset.
const EXAMPLES = [
  { name: "Detailed experience", text: "Bought this kettle in March. The lid hinge loosened after about six weeks, and the auto shut-off sometimes clicks before the water boils. Support replaced it within 10 days though, and the replacement has been fine so far." },
  { name: "Promotional", text: "Best product ever!!! Buy now at www.mega-deals-store.com and use code SAVE50 for 50% off. Limited time offer, free shipping!" },
  { name: "Generic praise", text: "Love this! Great product, works great and very comfortable. I love it and would definitely recommend it to anyone. Very pretty" },
];

export default function AnalyzePage() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const store = useStoreResults();

  async function run() {
    setLoading(true);
    setError("");
    try {
      setResult(await api.analyze(text, store));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHeader title="Single review analyzer"
        description="Paste a customer review to estimate whether it is genuine, generated, deceptive, promotional or low-content, with the evidence behind the estimate." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-3">
          <Textarea value={text} onChange={(e) => setText(e.target.value.slice(0, MAX))} rows={12}
            placeholder="Paste a review here…" aria-label="Review text" className="resize-y text-sm leading-relaxed"
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && text.trim()) run(); }} />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{text.length} / {MAX} characters</span>
            <span>{store ? "Result will be saved to history" : "Not saved (history off)"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={run} disabled={!text.trim() || loading}>
              {loading ? <Loader2 className="animate-spin" /> : <ScanText />} Analyze
            </Button>
            <Button variant="ghost" onClick={() => { setText(""); setResult(null); setError(""); }} disabled={!text}>Clear</Button>
          </div>
          <div className="pt-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Try an example</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <Button key={ex.name} variant="outline" size="sm" onClick={() => { setText(ex.text); setResult(null); }}>{ex.name}</Button>
              ))}
            </div>
          </div>
        </div>
        <div aria-live="polite">
          {error && <ErrorBox message={error} />}
          {loading && !result && (
            <div className="space-y-4"><Skeleton className="h-44 rounded-xl" /><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div>
          )}
          {result && <div className={loading ? "opacity-60 transition-opacity" : ""}><AnalysisResult r={result} /></div>}
          {!result && !loading && !error && (
            <EmptyState icon={ScanText} title="No review analyzed yet">
              Results include probabilities, a 0–100 risk score, reasons and highlighted phrases. Press Ctrl+Enter to analyze.
            </EmptyState>
          )}
        </div>
      </div>
    </>
  );
}
