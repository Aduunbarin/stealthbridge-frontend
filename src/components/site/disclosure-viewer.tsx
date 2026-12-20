"use client";
import { useState } from "react";
import { readDisclosure, type Disclosure } from "@stealthbridge/sdk/business";
import type { PaymentProofReport } from "@stealthbridge/sdk/private";
import { privateClient, privateErrorMessage } from "@/lib/private-payments";

type Check = { state: "busy" } | { state: "done"; report: PaymentProofReport } | { state: "error"; message: string };

/** An auditor opens a file someone gave them. It is read here and sent nowhere. */
export function DisclosureViewer() {
  const [file, setFile] = useState<Disclosure | null>(null);
  const [error, setError] = useState("");
  const [checks, setChecks] = useState<Record<number, Check>>({});
  async function open(f: File | undefined) {
    setFile(null); setError(""); setChecks({});
    if (!f) return;
    if (f.size > 5_000_000) return setError("This file is too large to be a StealthBridge payments file.");
    try { setFile(readDisclosure(await f.text())); } catch (e) { setError(privateErrorMessage(e)); }
  }
  async function check(i: number) {
    const set = (c: Check) => setChecks((all) => ({ ...all, [i]: c }));
    set({ state: "busy" });
    try { set({ state: "done", report: await (await privateClient()).verifyPaymentProof(file!.proofs[i]!) }); }
    catch (e) { set({ state: "error", message: privateErrorMessage(e) }); }
  }
  return (
    <div className="grid gap-8">
      <section className="sb-panel grid gap-3 md:!p-8">
        <label className="sb-field"><span>Payments file</span><input type="file" accept=".json,application/json" className="sb-input !h-auto !py-3" onChange={(e) => void open(e.target.files?.[0])} /></label>
        <p className="m-0 text-[14px] text-ink-2">The file is read in this browser. It isn&apos;t uploaded.</p>
        {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
      </section>
      {file ? <>
        <section className="sb-panel grid gap-4 md:!p-8" aria-labelledby="file-title">
          <h2 id="file-title" className="sb-h3">From {file.organization}</h2>
          <dl className="sb-details !mt-0"><dt>For</dt><dd>{file.auditor}</dd><dt>Purpose</dt><dd>{file.purpose}</dd><dt>Made on</dt><dd>{new Date(file.createdAt).toLocaleString()}</dd></dl>
          <p className="m-0 text-[14px] text-ink-2">Anyone could have typed these names, and the file may leave payments out. Make sure it came from the business.</p>
        </section>
        {file.records.length ? <section className="sb-panel grid gap-4 md:!p-8" aria-labelledby="records-title">
          <h2 id="records-title" className="sb-h3">Payments from the business&apos;s records</h2>
          <p className="m-0 text-[15px] text-ink-2">This is what the business says it paid. Stellar can confirm that a private payment happened at that time. It can&apos;t confirm the recipient or the amount. For that, ask the recipient for a proof.</p>
          <ul className="m-0 grid list-none gap-4 p-0" aria-label="Payments">
            {file.records.map((r) => <li key={r.id} className="grid gap-1 border-t border-line pt-4">
              <strong className="sb-amount">{r.amount} {r.asset}</strong>
              {r.reference ? <span>{r.reference}</span> : null}
              <span className="sb-break text-[14px] text-ink-2">To <span className="sb-mono">{r.recipient}</span></span>
              <span className="sb-break text-[14px] text-ink-2">Asked by <span className="sb-mono">{r.requestedBy}</span></span>
              <span className="sb-break text-[14px] text-ink-2">Approved by <span className="sb-mono">{r.approvedBy}</span> on {new Date(r.approvedAt * 1000).toLocaleDateString()}</span>
              <a className="sb-link" href={`https://stellar.expert/explorer/testnet/tx/${r.txHash}`} target="_blank" rel="noreferrer">See the transaction on Stellar Expert</a>
            </li>)}
          </ul>
        </section> : null}
        {file.proofs.length ? <section className="sb-panel grid gap-4 md:!p-8" aria-labelledby="proofs-title">
          <h2 id="proofs-title" className="sb-h3">Proofs of payments received</h2>
          <p className="m-0 text-[15px] text-ink-2">A proof shows that its maker owns these payments and what they were worth. Your browser checks it. The first check downloads about 13 MB.</p>
          {file.proofs.map((p, i) => { const c = checks[i]; return (
            <div key={i} className="grid gap-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3"><strong>Proof {i + 1} ({p.asset})</strong><button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" disabled={c?.state === "busy"} aria-busy={c?.state === "busy"} onClick={() => void check(i)}>{c?.state === "busy" ? "Checking…" : "Check this proof"}</button></div>
              {c?.state === "error" ? <p className="sb-field-error m-0" role="alert">{c.message}</p> : null}
              {c?.state === "done" ? <div role="status" className="sb-alert" data-tone={c.report.valid ? "success" : "danger"}><div className="grid gap-1">
                <strong>{c.report.valid ? "This proof is valid" : c.report.proofValid && c.report.contextValid && !c.report.poolStateKnown ? "This proof is too old to check. Ask for a new one." : "This proof isn't valid. Don't rely on it."}</strong>
                {c.report.valid ? <><span>Made for {c.report.auditor}: {c.report.purpose}</span>{c.report.payments.map((x) => <span key={x.id} className="sb-amount">{x.amount} {c.report.asset}</span>)}</> : null}
              </div></div> : null}
            </div>); })}
        </section> : null}
      </> : null}
    </div>
  );
}
