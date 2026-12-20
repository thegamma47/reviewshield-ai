"use client";

import { ArrowRight, Boxes, GitCompare, LayoutDashboard, ScanText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LabelChart } from "@/components/charts";
import { EmptyState, ErrorBox, LabelBadge, PageHeader, RiskBar, Section, Stat } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Analytics, type ModelInfo } from "@/lib/api";
import { pct } from "@/lib/labels";
import { useStoreResults } from "@/lib/settings";

const ACTIONS = [
  { href: "/analyze", icon: ScanText, title: "Analyze a review", text: "Paste one review, get an explained estimate." },
  { href: "/bulk", icon: Boxes, title: "Upload a file", text: "Score up to 5,000 reviews and find duplicates." },
  { href: "/compare", icon: GitCompare, title: "Compare reviews", text: "Check reviews for shared wording." },
];

export default function DashboardPage() {
  const [stats, setStats] = useState<Analytics | null>(null);
  const [model, setModel] = useState<ModelInfo | null>(null);
  const [error, setError] = useState("");
  const store = useStoreResults();

  useEffect(() => {
    Promise.all([api.analytics(), api.model()])
      .then(([a, m]) => { setStats(a); setModel(m); })
      .catch((e) => setError(e.message));
  }, []);

  const g = model?.tasks.generated;
  return (
    <>
      <PageHeader title="Dashboard" description="Overview of saved analyses and the active model." />
      {error && <div className="mb-6"><ErrorBox message={error} /></div>}

      <div className="grid gap-3 md:grid-cols-3">
        {ACTIONS.map(({ href, icon: Icon, title, text }) => (
          <Link key={href} href={href} className="group rounded-xl border bg-card p-4 transition-colors hover:border-foreground/30">
            <Icon className="size-5 text-muted-foreground" />
            <p className="mt-3 flex items-center gap-1 text-sm font-medium">{title}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></p>
            <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats ? (
          <>
            <Stat label="Saved analyses" value={stats.total.toLocaleString()} hint={store ? "history on" : "history off"} />
            <Stat label="Flagged rate" value={stats.total ? pct(stats.flagged_rate, 1) : "—"} />
            <Stat label="Average risk" value={stats.total ? stats.average_risk.toFixed(1) : "—"} />
            <Stat label="Model test F1" value={g ? g.test_at_fake_threshold.f1.toFixed(3) : "—"}
              hint={g ? `FPR ${pct(g.test_at_fake_threshold.false_positive_rate, 1)} at alert threshold` : undefined} />
          </>
        ) : !error && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>

      {stats && stats.total === 0 && (
        <div className="mt-6">
          <EmptyState icon={LayoutDashboard} title="No saved analyses">
            {store ? "Analyze reviews and they will appear here." : <>History is off, so nothing is stored. Turn it on in <Link href="/settings" className="underline">Settings</Link> to build up a dashboard.</>}
          </EmptyState>
        </div>
      )}
      {stats && stats.total > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Section title="Classification"><LabelChart counts={stats.labels} /></Section>
          <Section title="Recent analyses" action={<Link href="/analytics" className="text-xs text-muted-foreground hover:text-foreground">All analytics →</Link>}>
            <ul className="divide-y">
              {stats.recent.map((r, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5">
                  <p className="min-w-0 flex-1 truncate text-sm">{r.text}</p>
                  <LabelBadge label={r.label} />
                  <RiskBar score={r.risk_score} />
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
