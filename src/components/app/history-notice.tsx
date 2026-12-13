"use client";
import { useEffect, useState } from "react";
import { PauseCircle } from "lucide-react";
import { readHistoryStatus, type HistoryStatus } from "@/lib/history-status";

/**
 * First screen after sign-in: if a new device can't catch up on pool history
 * right now, say so plainly before the user tries to unlock or pay.
 */
export function HistoryNotice() {
  const [status, setStatus] = useState<HistoryStatus | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    readHistoryStatus(ctl.signal).then((s) => { if (!ctl.signal.aborted) setStatus(s); });
    return () => ctl.abort();
  }, []);
  if (status?.state !== "paused-for-new-devices") return null;
  return (
    <section className="sb-alert" data-tone="warning" aria-labelledby="history-notice-title" data-testid="history-notice">
      <PauseCircle size={18} aria-hidden />
      <div className="grid gap-1">
        <h2 id="history-notice-title" className="m-0 text-[15px] font-semibold text-ink">Private payments are paused on new devices</h2>
        <p className="m-0 text-[14px] text-ink-2">
          Stellar&apos;s public servers keep about 7 days of history, and the private pools are older than that. Until our history service is live, a browser that hasn&apos;t used private payments before can&apos;t catch up, so it can&apos;t show a private balance or send privately. Funds already in the pool are safe, and your public balance and address work as usual.
        </p>
        {status.usedHere ? (
          <p className="m-0 text-[14px] text-ink-2">This browser has used private payments before, so unlocking should still work here.</p>
        ) : null}
      </div>
    </section>
  );
}
