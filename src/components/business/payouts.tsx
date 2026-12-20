"use client";
import Link from "next/link";
import { useState } from "react";
import { Banknote, FileSearch, FileUp, Plus, RefreshCw } from "lucide-react";
import { checkNewPayout } from "@stealthbridge/sdk/business";
import { PageHeader } from "@/components/app/page-header";
import { AddressInput } from "@/components/ui/address-field";
import { AmountInput } from "@/components/ui/amount-input";
import { AssetSelect } from "@/components/ui/asset-select";
import { Form } from "@/components/ui/form";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";
import { canRequest, payoutsClient, usePayouts, type Payout } from "@/lib/payouts";
import { privateErrorMessage, type PrivateAsset } from "@/lib/private-payments";
import { useWorkspaces } from "@/lib/workspaces";
import { BusinessGate } from "./gate";
import { PayoutRow } from "./payout-parts";
import { PayoutImport } from "./payout-import";

const WHO_SEES = "Your team and StealthBridge's service can see this request. Stellar never shows the recipient or the amount.";

function RequestForm({ id, address, onDone }: { id: string; address: string; onDone: () => void }) {
  const [recipient, setRecipient] = useState("");
  const [asset, setAsset] = useState<PrivateAsset>("EURC");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  // The same id on a retry: asking twice can't make two payouts.
  const [payoutId, setPayoutId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setError("");
    const item = { id: payoutId, recipient, asset, amount, reference };
    if (recipient === address) return setError("That's your own address.");
    try { checkNewPayout(item); } catch (e) { return setError(privateErrorMessage(e)); }
    setBusy(true);
    try { await payoutsClient.create(id, [item]); setPayoutId(crypto.randomUUID()); onDone(); }
    catch (e) { setError(privateErrorMessage(e)); }
    finally { setBusy(false); }
  }
  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="new-payout">
      <h2 id="new-payout" className="sb-section-title">Ask for a payout</h2>
      <Form className="grid gap-5" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="sb-field">
          <label htmlFor="payout-to" className="sb-label">Who should be paid?</label>
          <AddressInput id="payout-to" value={recipient} onChange={setRecipient} describedBy="payout-to-hint" />
          <p id="payout-to-hint" className="sb-field-hint">Their private address (sbz1:…), or their Stellar address if they turned on private receiving.</p>
        </div>
        <AssetSelect value={asset} onChange={setAsset} />
        <div className="sb-field">
          <label htmlFor="payout-amount" className="sb-label">Amount</label>
          <AmountInput id="payout-amount" value={amount} onChange={setAmount} asset={asset} />
        </div>
        <div className="sb-field">
          <label htmlFor="payout-ref" className="sb-label">Reference (optional)</label>
          <input id="payout-ref" className="sb-input" value={reference} maxLength={140} onChange={(e) => setReference(e.target.value)} placeholder="Invoice 1042" autoComplete="off" aria-describedby="payout-ref-hint" />
          <p id="payout-ref-hint" className="sb-field-hint">For your records. It isn&apos;t put on Stellar.</p>
        </div>
        <p className="m-0 text-[14px] text-ink-2">{WHO_SEES}</p>
        {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
        <div><button type="submit" className="sb-btn sb-btn-primary" disabled={busy} aria-busy={busy}>Ask for approval</button></div>
      </Form>
    </section>
  );
}

function PayoutList({ id, address, payouts, onChanged }: { id: string; address: string; payouts: Payout[]; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function cancel(payoutId: string) {
    setBusy(true); setError("");
    try { await payoutsClient.cancel(id, [payoutId]); } catch (e) { setError(privateErrorMessage(e)); }
    finally { setBusy(false); onChanged(); }
  }
  return (
    <section className="sb-panel sb-card-flush" aria-labelledby="payouts-title">
      <div className="sb-card-head">
        <h2 id="payouts-title" className="sb-section-title">All payouts</h2>
        <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={onChanged}><RefreshCw size={14} aria-hidden /> Refresh</button>
      </div>
      {error ? <p className="sb-alert m-4" data-tone="danger" role="alert">{error}</p> : null}
      <ul className="sb-list" aria-label="Payouts">
        {payouts.map((p) => (
          <PayoutRow key={p.id} payout={p} address={address}>
            {p.status === "approved" && p.decidedBy === address ? <div><Link href={`/app/business/${id}/approvals`} className="sb-link">You approved this. Send it from Approvals</Link></div>
              : p.status === "pending" && p.requestedBy === address ? <div><button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy} onClick={() => void cancel(p.id)}>Cancel request</button></div> : null}
          </PayoutRow>
        ))}
      </ul>
      {payouts.length >= 200 ? <p className="sb-card-foot sb-subtle">Showing the latest 200.</p> : null}
    </section>
  );
}

export function BusinessPayouts({ id }: { id: string }) {
  const { address } = useWorkspaces();
  const { list, reload } = usePayouts(id);
  const [open, setOpen] = useState<"form" | "csv" | null>(null);
  const [notice, setNotice] = useState("");
  const done = (text: string) => { setOpen(null); setNotice(text); reload(); };
  return (
    <BusinessGate id={id}>
      {() => {
        const maker = list.state === "ready" && canRequest(list.role);
        return (
          <div className="sb-page">
            <PageHeader title="Payouts" description="Ask for a payment. Someone else on your team approves it and sends it privately."
              actions={maker ? <>
                <button type="button" className="sb-btn sb-btn-primary" aria-expanded={open === "form"} onClick={() => { setNotice(""); setOpen(open === "form" ? null : "form"); }}><Plus size={16} aria-hidden /> New payout</button>
                <button type="button" className="sb-btn sb-btn-secondary" aria-expanded={open === "csv"} onClick={() => { setNotice(""); setOpen(open === "csv" ? null : "csv"); }}><FileUp size={16} aria-hidden /> Import a file</button>
              </> : undefined} />
            {notice ? <p className="sb-alert" data-tone="success" role="status">{notice}</p> : null}
            {open === "form" ? <RequestForm id={id} address={address} onDone={() => done("Sent for approval. Nothing is paid until a teammate approves it and sends it.")} /> : null}
            {open === "csv" ? <PayoutImport id={id} onDone={(n) => done(`${n} ${n === 1 ? "payout" : "payouts"} sent for approval. Nothing is paid yet.`)} /> : null}
            {list.state === "loading" ? <LoadingPanel label="Loading payouts" rows={3} /> : null}
            {list.state === "error" ? <ErrorState title="Payouts couldn't be loaded." onRetry={reload}>{list.message}</ErrorState> : null}
            {list.state === "ready" ? (list.payouts.length === 0 ? (
              <section className="sb-panel"><EmptyState icon={<Banknote size={20} aria-hidden />} title="No payouts yet">
                {maker ? "Ask for one, or import a file of many." : "Owners, admins and operators can ask for payouts."}
              </EmptyState></section>
            ) : <>
              <PayoutList id={id} address={address} payouts={list.payouts} onChanged={reload} />
              <Link href={`/app/business/${id}/payouts/auditor`} className="sb-link"><FileSearch size={16} aria-hidden /> Show payments to an auditor</Link>
            </>) : null}
          </div>
        );
      }}
    </BusinessGate>
  );
}
