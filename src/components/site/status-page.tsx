"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { SiteShell } from "@/components/site/site-shell";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { overallState, runChecks, STATE_LABEL, type CheckResult, type CheckState } from "@/lib/status";
import { INCIDENTS_URL } from "@/lib/site-links";

const TONE: Record<CheckState, BadgeTone> = { operational: "private", degraded: "public", down: "failed", unknown: "neutral" };
const REFRESH_MS = 60_000;

const MEANING: Record<string, string> = {
  api: "Handles your profile, saved recipients and business workspaces. Your private payments don't depend on it.",
  "private-payments": "Whether the server has private payments switched on for Stellar Testnet.",
  history: "Lets a new browser catch up on pool activity older than Stellar's roughly 7-day window. Without it, new devices can't sync.",
  relay: "The shared address that submits a payment for you when Hide my address is on. It sees the transaction, never your keys, who you paid or how much.",
  rpc: "The public Stellar Testnet service your browser uses to read the chain and submit payments.",
};

function Row({ r }: { r: CheckResult }) {
  const pct = r.meter && r.meter.max > 0 ? Math.min(100, Math.round((r.meter.value / r.meter.max) * 100)) : null;
  return (
    <li className="sb-panel grid gap-3 !p-5 md:!p-6" data-testid={`check-${r.id}`} data-state={r.state}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 font-display text-lg font-semibold tracking-[-0.01em]">{r.name}</h3>
        <Badge tone={TONE[r.state]}>{STATE_LABEL[r.state]}</Badge>
      </div>
      <p className="m-0 text-[15px] text-ink">{r.detail}</p>
      {r.meter && pct !== null ? (
        <div className="grid gap-1.5">
          <div role="meter" aria-label={r.meter.label} aria-valuemin={0} aria-valuemax={r.meter.max} aria-valuenow={r.meter.value}
            aria-valuetext={`${r.meter.value} of ${r.meter.max} ${r.meter.unit}`}
            className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
          </div>
          <p className="m-0 text-[13px] text-ink-2">{r.meter.label}: {r.meter.value} of {r.meter.max} {r.meter.unit}</p>
        </div>
      ) : null}
      <p className="m-0 text-[13px] text-ink-2">{MEANING[r.id]}</p>
      <p className="m-0 text-[13px] text-ink-3">Checked at <time dateTime={new Date(r.checkedAt).toISOString()}>{new Date(r.checkedAt).toLocaleTimeString()}</time></p>
    </li>
  );
}

export function StatusPage() {
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const load = useCallback(async () => {
    const next = await runChecks();
    if (alive.current) setResults(next);
  }, []);
  const recheck = useCallback(async () => {
    setBusy(true);
    await load();
    if (alive.current) setBusy(false);
  }, [load]);
  useEffect(() => {
    alive.current = true;
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => { alive.current = false; clearInterval(timer); };
  }, [load]);

  const overall = results ? overallState(results) : null;
  return (
    <SiteShell current="status">
      <div className="sb-container grid gap-10 pb-24 pt-14 md:pt-20">
        <header className="grid gap-4">
          <span className="sb-kicker"><span className="sb-dot" aria-hidden /> Status <span className="sb-kicker-rule" aria-hidden /></span>
          <h1 className="sb-display sb-display-page m-0">System status.</h1>
          <p className="sb-lead m-0">Live checks, read from your browser. No sign-in needed.</p>
        </header>

        <section aria-labelledby="overall" className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="overall" className="sb-h2 m-0" role="status" aria-live="polite" data-testid="overall">
              {overall ? overall.headline : "Checking…"}
            </h2>
            <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => void recheck()} disabled={busy} aria-busy={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <RefreshCw size={16} aria-hidden />} Check again
            </button>
          </div>
          {results ? (
            <ul className="m-0 grid list-none gap-4 p-0" aria-label="Checks">
              {results.map((r) => <Row key={r.id} r={r} />)}
            </ul>
          ) : (
            <p className="m-0 text-ink-2">Reading the checks…</p>
          )}
        </section>

        <section aria-labelledby="notes" className="sb-panel grid gap-3">
          <h2 id="notes" className="sb-h3 m-0">What this page tells you</h2>
          <ul className="m-0 grid gap-2 pl-5 text-[15px] text-ink-2">
            <li>StealthBridge runs on Stellar Testnet with test assets only. No real money.</li>
            <li>The private pool is an unaudited developer preview built by others. This page can show that our services are up. It can&apos;t show that the pool is safe.</li>
            <li>Each check is read by your browser at the time shown. If a check can&apos;t be read, it says Unknown instead of guessing, and that can be a problem on your side, like being offline.</li>
          </ul>
          <p className="m-0 text-[15px]">
            <a href={INCIDENTS_URL} target="_blank" rel="noreferrer" className="sb-link inline-flex items-center gap-1.5">
              Incident history <ArrowUpRight size={14} aria-hidden /><span className="sb-sr-only">(opens in a new tab)</span>
            </a>
          </p>
        </section>
      </div>
    </SiteShell>
  );
}
