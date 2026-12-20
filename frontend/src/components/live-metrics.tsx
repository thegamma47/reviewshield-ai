"use client";

import { useEffect, useState } from "react";
import { api, type ModelInfo } from "@/lib/api";
import { pct } from "@/lib/labels";

/** Real metrics from the deployed model's evaluation run; renders nothing if the API is down. */
export function LiveMetrics() {
  const [m, setM] = useState<ModelInfo | null>(null);
  useEffect(() => { api.model().then(setM).catch(() => {}); }, []);
  if (!m) return <div className="mt-14 h-[76px]" />;
  const g = m.tasks.generated;
  const t = g.test_at_fake_threshold;
  const items = [
    ["Test F1", t.f1.toFixed(3)],
    ["Precision", t.precision.toFixed(3)],
    ["False-positive rate", pct(t.false_positive_rate, 1)],
    ["Held-out reviews", t.n.toLocaleString()],
  ];
  return (
    <div className="mt-14">
      <dl className="grid max-w-3xl grid-cols-2 gap-6 md:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Main model v{m.model_version} on the Fake Reviews Dataset test split (computer-generated vs original). Real-world performance on other domains will differ.
      </p>
    </div>
  );
}
