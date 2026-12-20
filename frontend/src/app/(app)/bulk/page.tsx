"use client";

import { ChevronDown, ChevronUp, Download, FileUp, Loader2, Search, Upload, X } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { AnalysisResult } from "@/components/analysis-result";
import { LabelChart, RiskHistogram } from "@/components/charts";
import { Disclaimer, EmptyState, ErrorBox, LabelBadge, PageHeader, RiskBar, Section, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Analysis, type BulkResult, type Label } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { LABELS, pct } from "@/lib/labels";
import { useStoreResults } from "@/lib/settings";
import { cn } from "@/lib/utils";

const PAGE = 25;
const ACCEPT = ".csv,.xlsx,.json,.txt";

export default function BulkPage() {
  const [file, setFile] = useState<File | null>(null);
  const [column, setColumn] = useState("");
  const [data, setData] = useState<BulkResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [filter, setFilter] = useState<Label | "All">("All");
  const [query, setQuery] = useState("");
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [detail, setDetail] = useState<Record<number, Analysis | "loading" | string>>({});
  const input = useRef<HTMLInputElement>(null);
  const store = useStoreResults();

  async function run(f = file) {
    if (!f) return;
    setLoading(true); setError(""); setOpen(null); setDetail({}); setPage(0);
    try {
      setData(await api.bulk(f, store, column.trim() || undefined));
    } catch (e) {
      setError((e as Error).message); setData(null);
    } finally {
      setLoading(false);
    }
  }

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f); setData(null); setError("");
  }

  async function toggle(id: number, text: string) {
    setOpen(open === id ? null : id);
    if (detail[id]) return;
    setDetail((d) => ({ ...d, [id]: "loading" }));
    try {
      const r = await api.analyze(text, false);
      setDetail((d) => ({ ...d, [id]: r }));
    } catch (e) {
      setDetail((d) => ({ ...d, [id]: (e as Error).message }));
    }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.toLowerCase();
    return data.results
      .filter((r) => (filter === "All" || r.label === filter) && (!q || r.text.toLowerCase().includes(q)))
      .sort((a, b) => (sortDesc ? b.risk_score - a.risk_score : a.risk_score - b.risk_score));
  }, [data, filter, query, sortDesc]);

  const hist = useMemo(() => Array.from({ length: 10 }, (_, b) => ({
    bucket: `${b * 10}-${b < 9 ? b * 10 + 9 : 100}`,
    count: data?.results.filter((r) => Math.min(Math.floor(r.risk_score / 10), 9) === b).length ?? 0,
  })), [data]);

  const counts = useMemo(() => {
    const c: Partial<Record<Label, number>> = {};
    data?.results.forEach((r) => { c[r.label] = (c[r.label] ?? 0) + 1; });
    return c;
  }, [data]);

  function exportCsv() {
    downloadCsv(`reviewshield-${file?.name.replace(/\.\w+$/, "") ?? "results"}.csv`, rows.map((r) => ({
      row: r.id + 1, review: r.text, date: r.date ?? "", prediction: r.label, risk_score: r.risk_score,
      fake_probability: r.fake_probability, genuine_probability: r.genuine_probability,
      deceptive_probability: r.deceptive_probability, promo_score: r.promo_score, confidence: r.confidence,
      duplicate_similarity: r.duplicate?.similarity ?? "", reasons: r.reasons.join(" | "),
    })));
  }

  const s = data?.summary;
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.ceil(rows.length / PAGE);

  return (
    <>
      <PageHeader title="Bulk review analysis"
        description="Upload CSV, Excel (.xlsx), JSON or TXT. Every review is scored and checked for duplicates within the file. Files are processed in memory and never executed." />

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        className={cn("rounded-xl border border-dashed p-6 transition-colors", drag ? "border-foreground/50 bg-muted/60" : "bg-card")}>
        <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
          <div className="grid size-10 place-items-center rounded-lg bg-muted"><FileUp className="size-5" /></div>
          <div className="flex-1">
            <p className="text-sm font-medium">{file ? file.name : "Drop a file here or choose one"}</p>
            <p className="text-xs text-muted-foreground">
              {file ? `${(file.size / 1024).toFixed(1)} KB` : "CSV, XLSX, JSON, TXT · up to 5 MB and 5,000 reviews · "}
              {!file && <a className="underline underline-offset-2" href="/samples/sample_reviews.csv" download>sample CSV</a>}
            </p>
          </div>
          <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <Button variant="outline" onClick={() => input.current?.click()}><Upload /> Choose file</Button>
          <Button onClick={() => run()} disabled={!file || loading}>
            {loading ? <Loader2 className="animate-spin" /> : null} Analyze file
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <label htmlFor="col">Text column (optional, auto-detected):</label>
          <Input id="col" value={column} onChange={(e) => setColumn(e.target.value)} placeholder="e.g. review" className="h-7 w-44 text-xs" />
          <span>· {store ? "Results will be saved to history" : "History off: nothing is stored"}</span>
        </div>
      </div>

      <div className="mt-6 space-y-6" aria-live="polite">
        {error && <ErrorBox message={error} />}
        {loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Analyzing reviews and comparing them for duplicates…</p>}
        {!data && !loading && !error && (
          <EmptyState icon={FileUp} title="No file analyzed yet">
            Columns named review, text, comment, content or body are detected automatically; a date column enables time filtering in Analytics.
          </EmptyState>
        )}

        {data && s && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Stat label="Total reviews" value={s.total} hint={s.skipped_empty ? `${s.skipped_empty} empty rows skipped` : `column “${data.text_column}”`} />
              <Stat label="Genuine" value={s.genuine} hint={pct(s.genuine / s.total)} />
              <Stat label="Suspicious" value={s.suspicious} hint={pct(s.suspicious / s.total)} />
              <Stat label="Fake / generated" value={s.fake} hint={pct(s.fake / s.total)} />
              <Stat label="Flagged (any)" value={`${s.spam_percentage.toFixed(1)}%`} hint={`${s.promotional} promo · ${s.duplicates} dup · ${s.irrelevant} irrelevant`} />
              <Stat label="Average risk" value={s.average_risk.toFixed(1)} hint={`${s.duplicate_groups} duplicate groups`} />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Section title="Classification" description="Reviews per predicted label"><LabelChart counts={counts} /></Section>
              <Section title="Risk distribution" description="Reviews per risk-score band"><RiskHistogram data={hist} /></Section>
            </div>

            {data.duplicate_groups.length > 0 && (
              <Section title="Duplicate groups" description="Reviews with ≥ 85% character-level similarity (TF-IDF cosine).">
                <ul className="space-y-1.5 text-sm">
                  {data.duplicate_groups.slice(0, 10).map((g) => (
                    <li key={g.join()} className="flex gap-3">
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">rows {g.map((i) => i + 1).join(", ")}</span>
                      <span className="truncate">{data.results[g[0]].text}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Results" description={`${rows.length} of ${s.total} reviews · click a row for the full explanation`}
              action={<Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}><Download /> Export CSV</Button>}>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Search reviews" aria-label="Search reviews" className="h-8 w-56 pl-8" />
                </div>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by label">
                  {(["All", ...LABELS] as const).map((l) => (
                    <button key={l} onClick={() => { setFilter(l); setPage(0); }} aria-pressed={filter === l}
                      className={cn("rounded-md border px-2 py-1 text-xs transition-colors", filter === l ? "bg-foreground text-background" : "hover:bg-muted")}>
                      {l}{l !== "All" && counts[l] ? ` ${counts[l]}` : ""}
                    </button>
                  ))}
                </div>
                {(query || filter !== "All") && <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setFilter("All"); }}><X /> Reset</Button>}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="w-12 py-2 font-medium">#</th>
                      <th className="py-2 font-medium">Review</th>
                      <th className="w-40 py-2 font-medium">Prediction</th>
                      <th className="w-28 py-2 font-medium">
                        <button onClick={() => setSortDesc(!sortDesc)} className="flex items-center gap-1 hover:text-foreground">
                          Risk {sortDesc ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />}
                        </button>
                      </th>
                      <th className="w-20 py-2 font-medium">Fake p</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => {
                      const d = detail[r.id];
                      return (
                        <Fragment key={r.id}>
                          <tr onClick={() => toggle(r.id, r.text)} className="cursor-pointer border-b align-top transition-colors hover:bg-muted/40" aria-expanded={open === r.id}>
                            <td className="py-2.5 font-mono text-xs text-muted-foreground">{r.id + 1}</td>
                            <td className="max-w-0 py-2.5 pr-4"><p className="truncate">{r.text}</p></td>
                            <td className="py-2.5"><LabelBadge label={r.label} /></td>
                            <td className="py-2.5"><RiskBar score={r.risk_score} /></td>
                            <td className="py-2.5 font-mono text-xs tabular-nums">{pct(r.fake_probability, 1)}</td>
                          </tr>
                          {open === r.id && (
                            <tr className="border-b bg-muted/20">
                              <td colSpan={5} className="p-4">
                                {d === "loading" && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Loading explanation…</p>}
                                {typeof d === "string" && d !== "loading" && <ErrorBox message={d} />}
                                {d && typeof d === "object" && (
                                  <>
                                    {r.duplicate && <p className="mb-3 text-xs">Batch duplicate check: {pct(r.duplicate.similarity)} similar to row(s) {r.duplicate.matches.map((m) => m + 1).join(", ")} ({r.duplicate.kind}).</p>}
                                    <AnalysisResult r={d} />
                                  </>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
                {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">No reviews match these filters.</p>}
              </div>
              {pages > 1 && (
                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Page {page + 1} of {pages}</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
                    <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
                  </div>
                </div>
              )}
            </Section>
            <Disclaimer text={data.disclaimer} />
          </>
        )}
      </div>
    </>
  );
}
