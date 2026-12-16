"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/states";
import { Section } from "@/components/settings/section";
import { signOut } from "@/components/settings/sign-out";
import { disconnectStellarWallet } from "@/lib/stellar-wallets";
import { forgetWallet } from "@/lib/wallet-memory";

type SessionRow = { session_id: string; label: string; created_at_unix: number; last_seen_unix: number; current: boolean };
type SessionList = { state: "loading" } | { state: "error" } | { state: "ready"; items: SessionRow[] };

function when(unix: number) {
  return new Date(unix * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function Sessions() {
  const router = useRouter();
  const [list, setList] = useState<SessionList>({ state: "loading" });
  const [busy, setBusy] = useState<"" | "here" | "everywhere">("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/account/sessions", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(10_000)]) })
      .then(async (r) => {
        const data = (await r.json()) as { items?: SessionRow[] };
        if (!r.ok || !Array.isArray(data.items)) throw Error();
        setList({ state: "ready", items: data.items });
      })
      .catch(() => { if (!ctl.signal.aborted) setList({ state: "error" }); });
    return () => ctl.abort();
  }, [attempt]);
  async function everywhere() {
    setBusy("everywhere"); setError("");
    try {
      const r = await fetch("/api/account/sessions", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "revoke_all" }) });
      if (!r.ok) throw Error("Couldn't sign out everywhere. Nothing was changed. Try again.");
      forgetWallet();
      await disconnectStellarWallet();
      router.replace("/login");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't sign out everywhere."); setBusy(""); }
  }
  return (
    <Section id="sessions" title="Sessions">
      <p className="text-[15px] text-ink-2">Each sign-in lasts up to two hours. Signing out everywhere ends every session, including this one.</p>
      {list.state === "loading" ? (
        <div className="grid gap-2" role="status" aria-label="Loading your sessions"><span className="sb-skeleton h-12" /><span className="sb-skeleton h-12" /></div>
      ) : list.state === "error" ? (
        <ErrorState title="We couldn't load your sessions." onRetry={() => { setList({ state: "loading" }); setAttempt((n) => n + 1); }}>You can still sign out on this device.</ErrorState>
      ) : (
        <ul className="sb-list" aria-label="Active sessions">
          {list.items.map((item) => (
            <li key={item.session_id} className="sb-row flex flex-wrap items-center justify-between gap-2">
              <span className="grid gap-0.5"><span className="font-medium">{item.label}</span><span className="text-[14px] text-ink-2">Signed in {when(item.created_at_unix)} · last active {when(item.last_seen_unix)}</span></span>
              {item.current ? <Badge tone="private">This device</Badge> : null}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="sb-btn sb-btn-secondary" disabled={!!busy} onClick={() => { setBusy("here"); setError(""); signOut(router).catch((e: unknown) => { setError(e instanceof Error ? e.message : "Couldn't sign out."); setBusy(""); }); }}>
          <LogOut size={16} aria-hidden /> Sign out on this device
        </button>
        <button type="button" className="sb-btn sb-btn-danger" disabled={!!busy || list.state === "error"} onClick={() => void everywhere()}>
          <LogOut size={16} aria-hidden /> {busy === "everywhere" ? "Signing out everywhere…" : "Sign out everywhere"}
        </button>
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Section>
  );
}
