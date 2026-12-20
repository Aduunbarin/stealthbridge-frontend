"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Download, FileSearch } from "lucide-react";
import { createDisclosure, disclosablePayouts } from "@stealthbridge/sdk/business";
import { PageHeader } from "@/components/app/page-header";
import { UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";
import { Form } from "@/components/ui/form";
import { saveFile } from "@/lib/passkey-account";
import { shortRecipient, usePayouts, type Payout } from "@/lib/payouts";
import { privateErrorMessage } from "@/lib/private-payments";
import { canManage } from "@/lib/workspaces";
import { BusinessGate, formatDate } from "./gate";

type Shared = { id: string; auditor: string; purpose: string; payments: number; at: string };
const KEY = (org: string) => `sb:disclosures:${org}`;
const readShared = (org: string): Shared[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEY(org)) ?? "[]"); return Array.isArray(v) ? (v as Shared[]) : []; } catch { return []; } };
const day = (v: string, end: boolean) => (v ? Math.floor(new Date(`${v}T${end ? "23:59:59" : "00:00:00"}`).getTime() / 1000) : undefined);

function Share({ id, name, payouts }: { id: string; name: string; payouts: Payout[] }) {
  const { status, data, client, exclusive } = usePrivatePayments();
  const [auditor, setAuditor] = useState("");
  const [purpose, setPurpose] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [proofs, setProofs] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState<Shared[]>(() => readShared(id));
  const range = { from: day(from, false), to: day(to, true) };
  const shown = disclosablePayouts(payouts, { ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) });
  const picked = shown.filter((p) => chosen.has(p.id));
  const all = shown.length > 0 && picked.length === shown.length;
  const received = data.receipts.filter((r) => r.kind === "private-receive");
  const flip = (set: ReadonlySet<string>, v: string) => { const n = new Set(set); if (!n.delete(v)) n.add(v); return n; };
  const remember = (list: Shared[]) => { setShared(list); try { localStorage.setItem(KEY(id), JSON.stringify(list.slice(0, 100))); } catch { /* the file is still saved */ } };
  async function make() {
    setBusy(true); setError("");
    try {
      // Names are checked before any proof is made.
      const base = { organization: name, auditor, purpose };
      if (auditor.trim().length < 2 || purpose.trim().length < 2) throw Object.assign(new Error("Enter who the file is for and why."), { code: "INVALID_INPUT" });
      const made = proofs.size ? await exclusive(() => client().provePayments([...proofs], { auditor: auditor.trim(), purpose: purpose.trim() })) : [];
      const file = createDisclosure({ ...base, payouts: picked, proofs: made });
      saveFile(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }), `stealthbridge-payments-${file.createdAt.slice(0, 10)}.json`);
      remember([{ id: file.id, auditor: file.auditor, purpose: file.purpose, payments: picked.length + proofs.size, at: file.createdAt }, ...shared]);
    } catch (e) { setError(privateErrorMessage(e)); }
    finally { setBusy(false); }
  }
  return <>
    <section className="sb-panel grid gap-3 md:!p-8" aria-labelledby="sees-title">
      <h2 id="sees-title" className="sb-section-title">What the auditor sees</h2>
      <ul className="m-0 grid list-disc gap-2 pl-5 text-[15px]">
        <li>For each payment you choose: recipient, amount, reference, who asked, who approved, and its transaction on Stellar.</li>
        <li>Nothing about your other payments, balances or keys.</li>
        <li>These are your business&apos;s own records. Stellar confirms that each transaction happened, not its recipient or amount. A recipient can prove what they received; a payer can&apos;t prove it.</li>
      </ul>
      <p className="m-0 text-[15px]"><strong>You can&apos;t take a file back.</strong> Once someone has it, they can keep it and pass it on. To stop sharing, don&apos;t give them new files.</p>
    </section>
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="make-title">
      <h2 id="make-title" className="sb-section-title">Make a file for an auditor</h2>
      <Form className="grid gap-5" noValidate onSubmit={(e) => { e.preventDefault(); void make(); }}>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="sb-field"><span>Auditor</span><input className="sb-input" value={auditor} maxLength={120} autoComplete="off" onChange={(e) => setAuditor(e.target.value)} /></label>
          <label className="sb-field"><span>Purpose</span><input className="sb-input" value={purpose} maxLength={120} autoComplete="off" placeholder="2026 annual audit" onChange={(e) => setPurpose(e.target.value)} /></label>
          <label className="sb-field"><span>Approved from</span><input type="date" className="sb-input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="sb-field"><span>Approved until</span><input type="date" className="sb-input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <fieldset className="m-0 grid gap-3 border-0 p-0">
          <legend className="sb-label mb-2">Payments to show</legend>
          {shown.length === 0 ? <p className="m-0 text-ink-2">No sent payments in these dates.</p> : <>
            <label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={() => setChosen(all ? new Set() : new Set(shown.map((p) => p.id)))} /> All {shown.length} in these dates</label>
            <div className="grid max-h-[320px] gap-2 overflow-auto rounded-[12px] border border-line p-4" tabIndex={0} role="group" aria-label="Sent payments">
              {shown.map((p) => <label key={p.id} className="flex items-baseline gap-3 text-[15px]"><input type="checkbox" checked={chosen.has(p.id)} onChange={() => setChosen((s) => flip(s, p.id))} /><span><strong className="sb-amount">{p.amount} {p.asset}</strong> {p.reference ? `· ${p.reference} ` : ""}· to <span className="sb-mono">{shortRecipient(p.recipient)}</span> · {formatDate(p.decidedAt ?? p.createdAt)}</span></label>)}
            </div>
          </>}
        </fieldset>
        <details>
          <summary className="cursor-pointer font-medium">Add proof of payments you received</summary>
          <div className="mt-3 grid gap-3">
            <p className="m-0 text-[14px] text-ink-2">A proof shows that you own a payment you received and its amount. Whoever holds it can later see when you spend that money. It stops verifying after a while, so make it right before the audit.</p>
            {status.state !== "ready" ? <UnlockPrivate compact /> : received.length === 0 ? <p className="m-0 text-[15px]">No private payments received on this device.</p>
              : received.map((r) => <label key={r.id} className="flex items-baseline gap-3 text-[15px]"><input type="checkbox" checked={proofs.has(r.id)} onChange={() => setProofs((s) => flip(s, r.id))} /><span><strong className="sb-amount">{r.amount} {r.asset}</strong> · {new Date(r.confirmedAt).toLocaleDateString()}</span></label>)}
          </div>
        </details>
        {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
        <div><button type="submit" className="sb-btn sb-btn-primary" disabled={busy || picked.length + proofs.size === 0} aria-busy={busy}><Download size={16} aria-hidden /> {busy && proofs.size ? "Making proofs on this device…" : `Save a file with ${picked.length + proofs.size} ${picked.length + proofs.size === 1 ? "payment" : "payments"}`}</button></div>
        <p className="m-0 text-[14px] text-ink-2">Send the file yourself, over a channel you trust. The auditor opens it at <Link className="sb-link" href="/disclosure">stealthbridge.vercel.app/disclosure</Link>, without an account. StealthBridge doesn&apos;t get a copy.</p>
      </Form>
    </section>
    {shared.length ? (
      <section className="sb-panel sb-card-flush" aria-labelledby="shared-title">
        <div className="sb-card-head"><h2 id="shared-title" className="sb-section-title">Files made in this browser</h2></div>
        <ul className="sb-list" aria-label="Files made">
          {shared.map((s) => <li key={s.id} className="sb-row flex-wrap"><span className="sb-row-main"><strong>{s.auditor}</strong><span>{s.purpose} · {s.payments} {s.payments === 1 ? "payment" : "payments"} · {new Date(s.at).toLocaleDateString()}</span></span>
            <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => remember(shared.filter((x) => x.id !== s.id))}>Remove from list</button></li>)}
        </ul>
        <p className="sb-card-foot sb-subtle">Removing one only clears it from this list. The auditor keeps the file.</p>
      </section>
    ) : null}
  </>;
}

export function BusinessAuditor({ id }: { id: string }) {
  const { list, reload } = usePayouts(id);
  return (
    <BusinessGate id={id} manage>
      {(b) => canManage(b.role) ? (
        <div className="sb-page">
          <PageHeader title="Show payments to an auditor" description="Choose exactly which payments someone else may see." actions={<Link href={`/app/business/${id}/payouts`} className="sb-btn sb-btn-ghost"><ArrowLeft size={16} aria-hidden /> Payouts</Link>} />
          {list.state === "loading" ? <LoadingPanel label="Loading payouts" /> : null}
          {list.state === "error" ? <ErrorState title="Payouts couldn't be loaded." onRetry={reload}>{list.message}</ErrorState> : null}
          {list.state === "ready" ? (list.payouts.length ? <Share id={id} name={b.name} payouts={list.payouts} />
            : <section className="sb-panel"><EmptyState icon={<FileSearch size={20} aria-hidden />} title="Nothing to show yet">Payments appear here after they were sent.</EmptyState></section>) : null}
        </div>
      ) : null}
    </BusinessGate>
  );
}
