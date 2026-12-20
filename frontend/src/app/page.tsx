import { ArrowRight, Boxes, Copy, FileSearch, GitCompare, Lightbulb, ScanText } from "lucide-react";
import Link from "next/link";
import { LiveMetrics } from "@/components/live-metrics";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";

const FEATURES = [
  { icon: ScanText, title: "Single review analysis", text: "Probability, 0–100 risk score, confidence band and highlighted phrases for any review." },
  { icon: Boxes, title: "Bulk uploads", text: "CSV, Excel, JSON or TXT. Filter, sort, search and export every scored review." },
  { icon: Copy, title: "Duplicate detection", text: "Character n-gram TF-IDF cosine catches exact copies and lightly edited templates." },
  { icon: Lightbulb, title: "Exact explanations", text: "Linear models let us show each term's true contribution — no invented reasons." },
  { icon: GitCompare, title: "Review comparison", text: "Side-by-side similarity, shared phrases and linguistic profile for 2–5 reviews." },
  { icon: FileSearch, title: "Transparent model card", text: "Datasets, licences, test metrics, false-positive rate and known limitations." },
];

const STEPS = [
  ["Read", "Reviews are tokenised into word n-grams plus 20 measurable style signals such as length, repetition and superlatives."],
  ["Score", "Two trained classifiers estimate whether text looks computer-generated or deceptive; rules flag promotions and low-content text."],
  ["Compare", "Within an upload, every review is compared with every other to find duplicates and templates."],
  ["Explain", "Each result lists the evidence behind it, and states that it is an estimate, not proof."],
];

export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-3">
          <Link href="/model" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">Model</Link>
          <ThemeToggle />
          <Link href="/dashboard" className={buttonVariants({ size: "sm" })}>Open app</Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pt-20 pb-16 md:pt-28">
          <p className="mb-5 inline-flex rounded-full border px-3 py-1 text-xs text-muted-foreground">Open-source · runs locally · no paid AI APIs</p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance md:text-6xl">
            Find fake, generated and spam reviews — and see why.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground text-pretty">
            ReviewShield scores customer reviews with machine-learning models trained on public research datasets,
            explains every estimate, and is honest about what writing style can and cannot prove.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/analyze" className={buttonVariants({ size: "lg", className: "px-4" })}>Analyze a review <ArrowRight /></Link>
            <Link href="/bulk" className={buttonVariants({ size: "lg", variant: "outline", className: "px-4" })}>Upload a file</Link>
          </div>
          <LiveMetrics />
        </section>

        <section className="border-t bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-px px-6 py-16 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="p-5">
                <Icon className="size-5 text-muted-foreground" />
                <h3 className="mt-3 font-medium">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t}>
                <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
                <p className="mt-1 font-medium">{t}</p>
                <p className="mt-1 text-sm text-muted-foreground">{d}</p>
              </li>
            ))}
          </ol>
          <p className="mt-12 max-w-2xl rounded-lg border p-4 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Built for trust & safety teams, marketplaces and analysts.</span>{" "}
            Results are meant to prioritise human review. A flagged review is not proof of fraud, and a genuine label is not a guarantee.
          </p>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-6 py-6 text-xs text-muted-foreground">
          <span>ReviewShield AI</span>
          <span>Datasets: Salminen et al. Fake Reviews Dataset (CC BY 4.0) · Ott et al. Deceptive Opinion Spam (CC BY-NC-SA 3.0)</span>
        </div>
      </footer>
    </div>
  );
}
