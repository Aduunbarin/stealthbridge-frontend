"use client";
import { useState } from "react";
import { Check, ClipboardCheck, X } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";
import { canApprove, noMoneyMoved, payoutsClient, usePayouts, type Payout } from "@/lib/payouts";
import { privateErrorMessage } from "@/lib/private-payments";
import { useWorkspaces } from "@/lib/workspaces";
import { BusinessGate } from "./gate";
import { PayoutRow, PayPanel } from "./payout-parts";
import { Treasury } from "./treasury";

function Waiting({ id, address, approver, payouts, onChanged }: { id: string; address: string; approver: boolean; payouts: Payout[]; onChanged: () => void }) {
  const mine = (p: Payout) => p.requestedBy === address;
  const decidable = approver ? payouts.filter((p) => !mine(p)) : [];
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ids = decidable.filter((p) => chosen.has(p.id)).map((p) => p.id);
  const all = decidable.length > 0 && ids.length === decidable.length;
  async function decide(action: "approve" | "reject") {
    setBusy(true); setError("");
    try { await payoutsClient[action](id, ids); setChosen(new Set()); } catch (e) { setError(privateErrorMessage(e)); }
    finally { setBusy(false); onChanged(); }
  }
  return (
    <section className="sb-panel sb-card-flush" aria-labelledby="waiting-title">
      <div className="sb-card-head">
        <h2 id="waiting-title" className="sb-section-title">Waiting for approval</h2>
        {decidable.length > 1 ? <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={all} onChange={() => setChosen(all ? new Set() : new Set(decidable.map((p) => p.id)))} /> Choose all</label> : null}
      </div>
      <ul className="sb-list" aria-label="Payouts waiting for approval">
        {payouts.map((p) => (
          <PayoutRow key={p.id} payout={p} address={address} select={decidable.includes(p) ? (
            <input type="checkbox" aria-label={`Choose ${p.amount} ${p.asset}`} checked={chosen.has(p.id)} onChange={() => setChosen((s) => { const n = new Set(s); if (!n.delete(p.id)) n.add(p.id); return n; })} />
          ) : undefined}>
            {mine(p) ? <p className="m-0 text-[14px] text-ink-2">You asked for this, so someone else has to approve it.</p> : null}
            <details className="text-[14px]"><summary className="cursor-pointer text-ink-2">Full address</summary><code className="sb-mono sb-break mt-2 block">{p.recipient}</code></details>
          </PayoutRow>
        ))}
      </ul>
      <div className="sb-card-foot grid gap-3">
        {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
        {approver ? <>
          <p className="m-0 text-[14px] text-ink-2">If you approve a payout, you&apos;re the one who sends it, from your own private balance. Check the recipient: a private payment can&apos;t be undone.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="sb-btn sb-btn-primary" disabled={busy || ids.length === 0} onClick={() => void decide("approve")}><Check size={16} aria-hidden /> Approve{ids.length > 1 ? ` ${ids.length}` : ""}</button>
            <button type="button" className="sb-btn sb-btn-secondary" disabled={busy || ids.length === 0} onClick={() => void decide("reject")}><X size={16} aria-hidden /> Reject{ids.length > 1 ? ` ${ids.length}` : ""}</button>
          </div>
        </> : <p className="m-0 text-[14px] text-ink-2">Owners, admins and approvers can approve payouts.</p>}
      </div>
    </section>
  );
}

export function BusinessApprovals({ id }: { id: string }) {
  const { address } = useWorkspaces();
  const { list, reload } = usePayouts(id);
  // Stays on screen after it was sent, so its receipt can be read.
  const [open, setOpen] = useState<string | null>(null);
  return (
    <BusinessGate id={id}>
      {() => {
        const payouts = list.state === "ready" ? list.payouts : [];
        const waiting = payouts.filter((p) => p.status === "pending");
        const toSend = payouts.filter((p) => p.decidedBy === address && (p.status === "approved" || noMoneyMoved(p) || p.id === open));
        return (
          <div className="sb-page">
            <PageHeader title="Approvals" description="No payment leaves with one person's say. A second teammate approves it, then sends it." />
            {list.state === "loading" ? <LoadingPanel label="Loading approvals" rows={3} /> : null}
            {list.state === "error" ? <ErrorState title="Approvals couldn't be loaded." onRetry={reload}>{list.message}</ErrorState> : null}
            {list.state === "ready" && toSend.length > 0 ? (
              <section className="sb-panel sb-card-flush" aria-labelledby="send-title">
                <div className="sb-card-head"><h2 id="send-title" className="sb-section-title">Approved by you, ready to send</h2></div>
                <ul className="sb-list" aria-label="Payouts ready to send">
                  {toSend.map((p) => (
                    <PayoutRow key={p.id} payout={p} address={address}>
                      {open === p.id ? <PayPanel payout={p} organizationId={id} address={address} onChanged={reload} />
                        : <div><button type="button" className="sb-btn sb-btn-primary sb-btn-sm" onClick={() => setOpen(p.id)}>{p.status === "failed" ? "Try again…" : "Send…"}</button></div>}
                    </PayoutRow>
                  ))}
                </ul>
              </section>
            ) : null}
            {list.state === "ready" ? (waiting.length > 0
              ? <Waiting id={id} address={address} approver={canApprove(list.role)} payouts={waiting} onChanged={reload} />
              : <section className="sb-panel"><EmptyState icon={<ClipboardCheck size={20} aria-hidden />} title="Nothing to approve">New payout requests show up here.</EmptyState></section>) : null}
            <Treasury id={id} address={address} />
          </div>
        );
      }}
    </BusinessGate>
  );
}
