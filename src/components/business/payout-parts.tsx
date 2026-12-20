"use client";
import { useState, type ReactNode } from "react";
import { Send } from "lucide-react";
import { payPayout } from "@stealthbridge/sdk/business";
import { ConfirmedReceipt, OperationProgress, UnlockPrivate, useOperation, usePrivatePayments } from "@/components/app/private-provider";
import { HideSenderToggle, RelayFallback, isRelayFailure, useHideSender } from "@/components/app/hide-sender";
import { Badge } from "@/components/ui/badge";
import { noMoneyMoved, PAYOUT_STATUS, payoutsClient, shortRecipient, type Payout } from "@/lib/payouts";
import { formatDate } from "./gate";

const shortAccount = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;

/** One payout: what is paid, its state, who asked and who decided. */
export function PayoutRow({ payout: p, address, children, select }: { payout: Payout; address: string; children?: ReactNode; select?: ReactNode }) {
  const who = (a: string) => (a === address ? "you" : shortAccount(a));
  const s = p.status === "failed" && !noMoneyMoved(p) ? { label: "Couldn't be confirmed", tone: "failed" as const } : PAYOUT_STATUS[p.status];
  return (
    <li className="grid gap-3 px-6 py-4" aria-label={`${p.amount} ${p.asset}${p.reference ? `, ${p.reference}` : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        {select}
        <span className="sb-row-main">
          <strong className="sb-amount">{p.amount} {p.asset}</strong>
          <span>{p.reference ? `${p.reference} · ` : ""}to <span className="sb-mono">{shortRecipient(p.recipient)}</span></span>
        </span>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="m-0 text-[14px] text-ink-2">
        Asked by {who(p.requestedBy)} on {formatDate(p.createdAt)}
        {p.decidedBy ? ` · ${p.status === "rejected" ? "rejected" : "approved"} by ${who(p.decidedBy)}` : ""}
        {p.status === "pending" || p.status === "approved" ? ` · expires ${formatDate(p.expiresAt)}` : ""}
      </p>
      {p.txHash ? (
        <details className="text-[14px]">
          <summary className="cursor-pointer text-ink-2">Details</summary>
          <p className="m-0 mt-2">What Stellar shows: a private payment was made, and when. Not the recipient or the amount. <a className="sb-link" href={`https://stellar.expert/explorer/testnet/tx/${p.txHash}`} target="_blank" rel="noreferrer">See it on Stellar Expert</a></p>
        </details>
      ) : null}
      {children}
    </li>
  );
}

/** The approver pays an approved payout from their own private balance, in this browser. */
export function PayPanel({ payout, organizationId, address, onChanged }: { payout: Payout; organizationId: string; address: string; onChanged: () => void }) {
  const { status, mode } = usePrivatePayments();
  const passkey = mode === "passkey";
  const op = useOperation();
  const [chosenHide, setHide] = useHideSender();
  const hide = passkey || chosenHide;
  const [recorded, setRecorded] = useState(false);
  const uncertain = op.errorCode === "PAYOUT_UNCERTAIN";
  const pay = (hideSender: boolean, checkedNotSent = false) => void op.run(async (client, onProgress) => {
    const done = await payPayout(payout, { organizationId, payouts: payoutsClient, client, account: address, onProgress, hideSender, checkedNotSent });
    setRecorded(done.receipt === null);
    onChanged();
    return done.receipt;
  });
  if (op.receipt) return <ConfirmedReceipt receipt={op.receipt} />;
  if (recorded) return <p className="sb-alert m-0" data-tone="success" role="status">This payment had already gone out. It&apos;s recorded now, and wasn&apos;t sent again.</p>;
  return (
    <div className="grid gap-4 rounded-[12px] border border-line p-4" data-testid="pay-panel">
      <p className="m-0 text-[14px] text-ink-2">Paid from <strong className="text-ink">your own private balance</strong>, not a shared one. The payment is prepared in this browser. Stellar shows that a private payment was made, not to whom or how much.</p>
      {passkey ? null : <HideSenderToggle checked={hide} onChange={(v) => { op.reset(); setHide(v); }} disabled={op.busy} />}
      {status.state !== "ready" ? <UnlockPrivate compact /> : null}
      <OperationProgress event={op.progress} />
      {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
      {uncertain ? (
        <div className="grid gap-2">
          <p className="m-0 text-[14px] text-ink-2">Look at your balance and Activity first. If the payment is there, don&apos;t send it again.</p>
          <div><button type="button" className="sb-btn sb-btn-danger sb-btn-sm" disabled={op.busy} onClick={() => pay(hide, true)}>I checked: it wasn&apos;t sent. Pay now</button></div>
        </div>
      ) : !passkey && isRelayFailure(op.errorCode) ? (
        <RelayFallback busy={op.busy} onSendFromOwnAddress={() => { setHide(false); pay(false); }} />
      ) : (
        <div><button type="button" className="sb-btn sb-btn-primary" disabled={status.state !== "ready" || op.busy} aria-busy={op.busy} onClick={() => pay(hide)}><Send size={16} aria-hidden /> Send privately</button></div>
      )}
    </div>
  );
}
