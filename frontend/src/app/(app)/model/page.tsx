"use client";

import { useEffect, useState } from "react";
import { CurveChart } from "@/components/charts";
import { ErrorBox, PageHeader, Section, Stat } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type ModelInfo, type Task } from "@/lib/api";
import { pct } from "@/lib/labels";
import { cn } from "@/lib/utils";

const NAMES: Record<string, string> = {
  logistic_regression: "TF-IDF + Logistic Regression",
  linear_svm: "TF-IDF + Linear SVM (calibrated)",
  random_forest: "Random Forest (SVD-300)",
  gradient_boosting: "Gradient Boosting (SVD-300)",
};

function Confusion({ cm }: { cm: { tn: number; fp: number; fn: number; tp: number } }) {
  const total = cm.tn + cm.fp + cm.fn + cm.tp;
  const cell = (v: number, label: string, bad: boolean) => (
    <div className={cn("rounded-lg border p-3 text-center", bad && "border-[var(--c-fake)]/40")}>
      <p className="font-mono text-lg tabular-nums">{v.toLocaleString()}</p>
      <p className="text-[11px] text-muted-foreground">{label} · {pct(v / total, 1)}</p>
    </div>
  );
  return (
    <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 text-xs">
      <span />
      <span className="text-center text-muted-foreground">Predicted genuine</span>
      <span className="text-center text-muted-foreground">Predicted fake</span>
      <span className="text-muted-foreground">Actually genuine</span>{cell(cm.tn, "true negative", false)}{cell(cm.fp, "false positive", true)}
      <span className="text-muted-foreground">Actually fake</span>{cell(cm.fn, "false negative", true)}{cell(cm.tp, "true positive", false)}
    </div>
  );
}

function TaskView({ t, title, role }: { t: Task; title: string; role: string }) {
  const at = t.test_at_fake_threshold;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{role}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Test precision" value={at.precision.toFixed(3)} hint={`at threshold ${t.fake_threshold}`} />
        <Stat label="Test recall" value={at.recall.toFixed(3)} />
        <Stat label="False-positive rate" value={pct(at.false_positive_rate, 1)} hint="genuine reviews wrongly flagged" />
        <Stat label="ROC-AUC" value={at.roc_auc.toFixed(3)} hint={`n = ${at.n.toLocaleString()} held-out reviews`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Dataset">
          <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-xs">
            <dt className="text-muted-foreground">Name</dt><dd>{t.dataset.name}</dd>
            <dt className="text-muted-foreground">License</dt><dd>{t.dataset.license}</dd>
            <dt className="text-muted-foreground">Labels</dt><dd>{t.dataset.labels}</dd>
            <dt className="text-muted-foreground">Domain</dt><dd>{t.dataset.domain}</dd>
            <dt className="text-muted-foreground">Split</dt><dd>{t.split_sizes.train.toLocaleString()} train · {t.split_sizes.validation.toLocaleString()} validation · {t.split_sizes.test.toLocaleString()} test</dd>
            <dt className="text-muted-foreground">Source</dt><dd><a className="underline underline-offset-2" href={t.dataset.source} target="_blank" rel="noreferrer">{t.dataset.source}</a></dd>
          </dl>
        </Section>
        <Section title="Confusion matrix" description={`Test set at the alert threshold (${t.fake_threshold_rule})`}>
          <Confusion cm={at.confusion_matrix} />
        </Section>
      </div>
      <Section title="Model comparison" description="Selected on validation F1; test set scored once. Threshold 0.5 in this table.">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-muted-foreground">
              {["Model", "Accuracy", "Precision", "Recall", "F1", "ROC-AUC", "PR-AUC", "FPR", "Val F1"].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {Object.entries(t.models).map(([name, m]) => (
                <tr key={name} className={cn("border-b last:border-0", name === t.deployed_model && "font-medium")}>
                  <td className="py-2 pr-3">{NAMES[name] ?? name}{name === t.deployed_model && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px]">deployed</span>}</td>
                  {[m.test.accuracy, m.test.precision, m.test.recall, m.test.f1, m.test.roc_auc, m.test.pr_auc, m.test.false_positive_rate, m.validation.f1].map((v, i) => (
                    <td key={i} className="py-2 pr-3 font-mono tabular-nums">{v.toFixed(3)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="ROC curve" description="Deployed model, test set"><CurveChart data={t.curves.roc} x="fpr" y="tpr" xLabel="False-positive rate" yLabel="True-positive rate" /></Section>
        <Section title="Precision–recall curve" description="Deployed model, test set"><CurveChart data={t.curves.pr} x="recall" y="precision" xLabel="Recall" yLabel="Precision" /></Section>
      </div>
    </section>
  );
}

export default function ModelPage() {
  const [m, setM] = useState<ModelInfo | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.model().then(setM).catch((e) => setError(e.message)); }, []);

  return (
    <>
      <PageHeader title="Model information" description="Every metric on this page is read from the evaluation run that produced the deployed model files." />
      {error && <ErrorBox message={error} />}
      {!m && !error && <Skeleton className="h-96 rounded-xl" />}
      {m && (
        <div className="space-y-10">
          <div className="grid gap-3 md:grid-cols-4">
            <Stat label="Model version" value={m.model_version} />
            <Stat label="Trained" value={new Date(m.trained_at).toLocaleDateString()} hint={m.trained_at} />
            <Stat label="Languages" value={m.supported_languages.join(", ")} />
            <Stat label="Architecture" value="Linear" hint="TF-IDF (1–2 grams) + 20 style features" />
          </div>

          <Section title="Confidence, probability and accuracy are different things">
            <dl className="grid gap-3 text-sm md:grid-cols-3">
              {Object.entries(m.terminology).map(([k, v]) => (
                <div key={k}><dt className="font-medium capitalize">{k.replace(/_/g, " ")}</dt><dd className="mt-0.5 text-muted-foreground">{v}</dd></div>
              ))}
            </dl>
          </Section>

          <Section title="How labels and the risk score are assigned">
            <p className="mb-3 font-mono text-xs">{m.risk_score_formula}</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">{m.label_rules.map((r) => <li key={r}>{r}</li>)}</ol>
            <p className="mt-3 text-xs text-muted-foreground">Rules are checked in this order; the first match wins.</p>
          </Section>

          <TaskView t={m.tasks.generated} title="Main model: computer-generated review detection"
            role="Drives the fake / genuine probability, the Bot-generated label and the explanations." />
          <TaskView t={m.tasks.deceptive} title="Secondary model: deceptive opinion spam"
            role="Hotel-domain signal for paid, deliberately deceptive reviews. Down-weighted to 0.7× in the risk score outside that domain." />

          <Section title="Known limitations">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Writing style alone cannot prove a review is fake. Use results to prioritise human review, not to remove reviews automatically.</li>
              <li>The main model learned what 2021-era (GPT-2) generated text looks like; modern LLM-written reviews may be missed.</li>
              <li>Very short reviews lean toward “generated” because review length is the model&apos;s strongest style feature.</li>
              <li>Training sets are balanced 50/50. Real platforms have far fewer fakes, so the share of flagged reviews that are truly fake will be lower than the test precision suggests.</li>
              <li>Promotional, duplicate and irrelevant labels come from rules and similarity measures without a labelled evaluation set.</li>
              <li>English only. The deceptive-review dataset is licensed for non-commercial use only.</li>
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
