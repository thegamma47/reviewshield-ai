"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorBox, PageHeader, Section } from "@/components/common";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { API_URL, api } from "@/lib/api";
import { setStoreResults, useStoreResults } from "@/lib/settings";

export default function SettingsPage() {
  const store = useStoreResults();
  const [health, setHealth] = useState<string>("checking…");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    api.health().then((h) => setHealth(`online · model ${h.model_version}`)).catch(() => setHealth("unreachable"));
  }, []);

  async function clear() {
    setBusy(true); setError(""); setMsg("");
    try {
      const r = await api.clearHistory();
      setMsg(`Deleted ${r.deleted} saved ${r.deleted === 1 ? "analysis" : "analyses"}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false); setConfirm(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-2xl space-y-4">
        <Section title="Result history" description="Off by default. When on, analyzed review text and results are stored in the server database to power the Dashboard and Analytics.">
          <label className="flex items-center justify-between gap-4 text-sm">
            <span>Save analyzed reviews</span>
            <Switch checked={store} onCheckedChange={(v) => setStoreResults(v)} aria-label="Save analyzed reviews" />
          </label>
          <div className="mt-4 border-t pt-4">
            {!confirm ? (
              <Button variant="destructive" size="sm" onClick={() => setConfirm(true)}><Trash2 /> Delete all saved analyses</Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Permanently delete every saved analysis? This cannot be undone.</span>
                <Button variant="destructive" size="sm" onClick={clear} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Delete</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>Cancel</Button>
              </div>
            )}
            {msg && <p className="mt-2 text-xs text-muted-foreground" role="status">{msg}</p>}
            {error && <div className="mt-2"><ErrorBox message={error} /></div>}
          </div>
        </Section>
        <Section title="Appearance"><ThemeToggle /></Section>
        <Section title="API connection" description="Set NEXT_PUBLIC_API_URL at build time to point at another backend.">
          <dl className="grid grid-cols-[100px_1fr] gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Endpoint</dt><dd className="font-mono text-xs">{API_URL}</dd>
            <dt className="text-muted-foreground">Status</dt><dd>{health}</dd>
          </dl>
        </Section>
        <Section title="Limits">
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>Uploads: CSV, XLSX, JSON, TXT up to 5 MB and 5,000 reviews</li>
            <li>Single review: up to 5,000 characters</li>
            <li>Comparison: 2–5 reviews</li>
            <li>Rate limit: 60 requests per minute per IP</li>
          </ul>
        </Section>
      </div>
    </>
  );
}
