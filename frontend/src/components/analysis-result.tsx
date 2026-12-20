"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { Analysis, Highlight, Term } from "@/lib/api";
import { pct } from "@/lib/labels";
import { Disclaimer, LabelBadge, Section } from "@/components/common";

function HighlightedText({ text, highlights }: { text: string; highlights: Highlight[] }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  highlights.forEach((h, i) => {
    if (h.start > pos) parts.push(text.slice(pos, h.start));
    parts.push(
      <mark key={i} className={h.source === "rule" ? "hl-rule" : "hl-model"} title={h.reason}>
        {text.slice(h.start, h.end)}
      </mark>,
    );
    pos = h.end;
  });
  parts.push(text.slice(pos));
  return <p className="whitespace-pre-wrap text-sm leading-relaxed">{parts}</p>;
}

function ProbRow({ label, value, color, note }: { label: string; value: number; color: string; note?: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}{note && <span className="ml-1 opacity-70">({note})</span>}</span>
        <span className="font-mono tabular-nums">{pct(value, 1)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${value * 100}%`, background: color }} />
      </div>
    </div>
  );
}

function TermList({ terms }: { terms: Term[] }) {
  const max = Math.max(...terms.map((t) => Math.abs(t.weight)), 0.001);
  if (!terms.length) return <p className="text-xs text-muted-foreground">None</p>;
  return (
    <ul className="space-y-1.5">
      {terms.map((t) => (
        <li key={t.term} className="grid grid-cols-[1fr_80px_48px] items-center gap-2 text-xs">
          <span className="truncate font-mono">{t.term}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full" style={{ width: `${(Math.abs(t.weight) / max) * 100}%`, background: t.weight > 0 ? "var(--c-fake)" : "var(--c-genuine)" }} />
          </span>
          <span className="text-right font-mono tabular-nums text-muted-foreground">{t.weight > 0 ? "+" : ""}{t.weight.toFixed(2)}</span>
        </li>
      ))}
    </ul>
  );
}

export function AnalysisResult({ r }: { r: Analysis }) {
  const e = r.explanation;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Prediction</p>
            <div className="mt-1.5"><LabelBadge label={r.label} className="text-sm" /></div>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-muted-foreground">Risk score</p>
            <p className="text-3xl font-semibold tabular-nums tracking-tight">{r.risk_score}<span className="text-base text-muted-foreground">/100</span></p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <ProbRow label="Fake (computer-generated) probability" value={r.fake_probability} color="var(--c-bot)" />
          <ProbRow label="Genuine probability" value={r.genuine_probability} color="var(--c-genuine)" />
          <ProbRow label="Deceptive-style probability" value={r.deceptive_probability} color="var(--c-fake)" note="hotel-trained" />
          <ProbRow label="Promotional rule score" value={r.promo_score} color="var(--c-promo)" note="rule-based" />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Confidence: <span className="font-medium text-foreground">{r.confidence}</span>. This measures how far the main
          model&apos;s probability is from 50/50, not how accurate it is.
        </p>
      </div>

      <Section title="Why this result" description="Each reason comes from a model output or a named rule.">
        <ul className="space-y-2 text-sm">
          {r.reasons.map((x) => <li key={x} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-foreground/50" />{x}</li>)}
        </ul>
      </Section>

      <Section title="Highlighted text"
        description="Red: terms the model weighted toward computer-generated. Orange: promotional phrases found by rules. Hover for details.">
        <HighlightedText text={r.text} highlights={r.highlights} />
        {!r.highlights.length && <p className="mt-2 text-xs text-muted-foreground">No terms highlighted.</p>}
      </Section>

      {e && (
        <Section title="Model explanation"
          description="Exact per-feature contributions to the main model's log-odds (coefficient × feature value). Positive pushes toward computer-generated.">
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="mb-2 flex items-center gap-1 text-xs font-medium"><ArrowUpRight className="size-3.5" />Toward generated</p>
              <TermList terms={e.toward_fake} />
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1 text-xs font-medium"><ArrowDownRight className="size-3.5" />Toward genuine</p>
              <TermList terms={e.toward_genuine} />
            </div>
            <div>
              <p className="mb-2 text-xs font-medium">Style signals</p>
              <TermList terms={e.style_signals.map((s) => ({ term: s.label, weight: s.weight }))} />
            </div>
          </div>
        </Section>
      )}

      <Disclaimer text={r.disclaimer} />
    </div>
  );
}
