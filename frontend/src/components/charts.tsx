"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Label } from "@/lib/api";
import { LABEL_COLORS, LABELS } from "@/lib/labels";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--popover-foreground)" },
  labelStyle: { color: "var(--popover-foreground)", fontWeight: 500 },
  itemStyle: { color: "var(--popover-foreground)" },
  cursor: { fill: "var(--muted)", opacity: 0.5 },
};

/** Horizontal bar per label, fixed label colours, values direct-labelled. */
export function LabelChart({ counts }: { counts: Partial<Record<Label, number>> }) {
  const data = LABELS.map((l) => ({ label: l, count: counts[l] ?? 0 }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 32 }} barCategoryGap={6}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={118} {...axis} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="count" name="Reviews" radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 11, fill: "var(--foreground)" }}>
          {data.map((d) => <Cell key={d.label} fill={LABEL_COLORS[d.label]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RiskHistogram({ data }: { data: { bucket: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="var(--c-grid)" />
        <XAxis dataKey="bucket" {...axis} interval={0} tickFormatter={(b: string) => b.split("-")[0]} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltipStyle} formatter={(v) => [v, "Reviews"]} labelFormatter={(l) => `Risk ${l}`} />
        <Bar dataKey="count" fill="var(--c-series)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Daily stacked bars: flagged vs genuine (two series, legend + tooltip). */
export function TrendChart({ data }: { data: ({ date: string; total: number } & Partial<Record<Label, number>>)[] }) {
  const rows = data.map((d) => ({ date: d.date, Genuine: d.Genuine ?? 0, Flagged: d.total - (d.Genuine ?? 0) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ top: 8, right: 8, left: -16 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke="var(--c-grid)" />
        <XAxis dataKey="date" {...axis} minTickGap={24} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltipStyle} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Flagged" stackId="a" fill="var(--c-fake)" stroke="var(--card)" strokeWidth={2} />
        <Bar dataKey="Genuine" stackId="a" fill="var(--c-genuine)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CurveChart({ data, x, y, xLabel, yLabel }: {
  data: Record<string, number>[]; x: string; y: string; xLabel: string; yLabel: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 12 }}>
        <CartesianGrid stroke="var(--c-grid)" />
        <XAxis dataKey={x} type="number" domain={[0, 1]} {...axis} label={{ value: xLabel, position: "insideBottom", offset: -8, fontSize: 11, fill: "var(--muted-foreground)" }} />
        <YAxis type="number" domain={[0, 1]} {...axis} />
        <Tooltip {...tooltipStyle} formatter={(v) => [Number(v).toFixed(3), yLabel]} labelFormatter={(l) => `${xLabel} ${Number(l).toFixed(3)}`} />
        <Line dataKey={y} stroke="var(--c-series)" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
