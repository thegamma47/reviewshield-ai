"use client";

import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LabelChart, RiskHistogram, TrendChart } from "@/components/charts";
import { EmptyState, ErrorBox, PageHeader, Section, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Analytics } from "@/lib/api";
import { pct } from "@/lib/labels";

export default function AnalyticsPage() {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    api.analytics(start || undefined, end || undefined)
      .then((d) => { if (live) { setData(d); setError(""); } })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [start, end, nonce]);

  const load = () => { setLoading(true); setNonce((n) => n + 1); };

  return (
    <>
      <PageHeader title="Analytics"
        description="Aggregates over saved analyses. Dates use the review's own timestamp when the upload had one, otherwise the analysis time."
        action={
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <label className="grid gap-1">From<Input type="date" value={start} max={end || undefined} onChange={(e) => { setLoading(true); setStart(e.target.value); }} className="h-8 w-36" /></label>
            <label className="grid gap-1">To<Input type="date" value={end} min={start || undefined} onChange={(e) => { setLoading(true); setEnd(e.target.value); }} className="h-8 w-36" /></label>
            <Button variant="outline" size="sm" onClick={load} aria-label="Refresh">{loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}</Button>
          </div>
        } />
      {error && <ErrorBox message={error} />}
      {loading && !data && <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>}
      {data && data.total === 0 && (
        <EmptyState icon={BarChart3} title={start || end ? "No saved analyses in this date range" : "No saved analyses yet"}>
          Analytics only covers results you chose to save. Turn on <Link href="/settings" className="underline">result history</Link>, then analyze reviews.
        </EmptyState>
      )}
      {data && data.total > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Reviews analyzed" value={data.total.toLocaleString()} />
            <Stat label="Flagged rate" value={pct(data.flagged_rate, 1)} hint="any label except Genuine" />
            <Stat label="Genuine" value={pct(data.genuine_rate, 1)} />
            <Stat label="Suspicious" value={pct(data.suspicious_rate, 1)} />
            <Stat label="Duplicates" value={data.duplicates} hint={`avg risk ${data.average_risk.toFixed(1)}`} />
          </div>
          <Section title="Flagged vs genuine over time" description="Reviews per day">
            <TrendChart data={data.trend} />
          </Section>
          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Classification"><LabelChart counts={data.labels} /></Section>
            <Section title="Risk distribution"><RiskHistogram data={data.risk_distribution} /></Section>
          </div>
          <Section title="Most frequent spam phrases" description="Promotional phrases, links and codes found by the rule-based detector">
            {data.top_phrases.length ? (
              <table className="w-full text-sm">
                <tbody>
                  {data.top_phrases.map((p) => (
                    <tr key={p.phrase} className="border-b last:border-0">
                      <td className="py-1.5 font-mono text-xs">{p.phrase}</td>
                      <td className="w-1/2 py-1.5">
                        <div className="h-1.5 rounded-full bg-[var(--c-promo)]" style={{ width: `${(p.count / data.top_phrases[0].count) * 100}%` }} />
                      </td>
                      <td className="w-12 py-1.5 text-right font-mono text-xs tabular-nums">{p.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-sm text-muted-foreground">No promotional phrases detected in this range.</p>}
          </Section>
        </div>
      )}
    </>
  );
}
