"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { ArrowLeft, Loader2, MoveRight, Plus } from "lucide-react";
import { PRIVATE_ASSETS } from "@/lib/assets";
import { formatAmount } from "@/lib/horizon";
import {
  moveProgressLabel, privateErrorMessage, PREVIOUS_DEPLOYMENT,
  type MoveProgressEvent, type MoveReceipt, type PrivateAsset,
} from "@/lib/private-payments";
import { reportClientError } from "@/lib/error-report";
import { shortAddress } from "@/components/app-shell";
import { Receipt } from "@/components/ui/receipt";
import { EmptyState } from "@/components/ui/states";
import { TransactionDetails, UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { localTime } from "@/lib/relative-time";

/** What the previous pool holds on this device, from the SDK; empty when there is no previous deployment. */
export function usePreviousFunds(): Array<{ asset: PrivateAsset; amount: string }> {
  const { status, data } = usePrivatePayments();
  if (status.state !== "ready") return [];
  const held = data.balances?.previous?.private ?? [];
  return PRIVATE_ASSETS.flatMap((asset) => {
    const amount = held.find((b) => b.asset === asset)?.amount ?? "0";
    return Number(amount) > 0 ? [{ asset, amount }] : [];
  });
}

/** Balance: shown only when the previous pool holds something (or can't be read) on this device. */
export function PreviousPoolFunds() {
  const { status, data, mode } = usePrivatePayments();
  const held = usePreviousFunds();
  const unavailable = status.state === "ready" ? data.balances?.previous?.unavailable : undefined;
  if (mode === "passkey") {
    return PREVIOUS_DEPLOYMENT ? (
      <p className="m-0 text-[14px] text-ink-2" data-testid="previous-pool-passkey">A passkey account only works with the current pools. Funds you hold in a previous pool can be moved with your Stellar wallet: switch to it in Settings.</p>
    ) : null;
  }
  if (held.length === 0 && !unavailable) return null;
  return (
    <div className="grid gap-3 rounded-xl border border-line p-4" data-testid="previous-pool">
      <h3 className="sb-h3 m-0 text-[17px]">Funds in the previous pool</h3>
      {unavailable ? (
        <p className="m-0 text-[14px] text-ink-2">We couldn&apos;t read the previous pool on this device: {privateErrorMessage(unavailable)}</p>
      ) : (
        <>
          <ul className="m-0 grid list-none gap-1 p-0">
            {held.map((b) => (
              <li key={b.asset} className="flex items-baseline justify-between gap-4">
                <span className="text-ink-2">{b.asset}</span><span className="sb-amount">{formatAmount(b.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[14px] text-ink-2">The private pools were updated. These funds are still yours, but new payments use the updated pool.</p>
          <div><Link href="/app/move" className="sb-btn sb-btn-secondary sb-btn-sm"><MoveRight size={15} aria-hidden /> Move your private funds to the updated pool</Link></div>
        </>
      )}
    </div>
  );
}

type Run =
  | { state: "idle" }
  | { state: "running"; progress: MoveProgressEvent | null }
  | { state: "done"; receipt: MoveReceipt }
  | { state: "failed"; message: string; incomplete?: { amount: string; asset: string; account: string; txHash: string; unconfirmed: boolean } };

/**
 * Move private funds from the previous pool to the updated one: a review
 * that says what is public before the wallet is asked, honest progress for
 * both public steps, and a receipt only after Stellar confirms both.
 */
export function MoveFlow({ address }: { address: string }) {
  const { status, client, exclusive, refresh } = usePrivatePayments();
  const held = usePreviousFunds();
  const [chosen, setChosen] = useState<PrivateAsset | null>(null);
  const [run, setRun] = useState<Run>({ state: "idle" });
  const asset = chosen ?? held[0]?.asset ?? null;
  const amount = held.find((b) => b.asset === asset)?.amount ?? null;

  const move = useCallback(async (a: PrivateAsset) => {
    setRun({ state: "running", progress: null });
    try {
      const c = client();
      const receipt = await exclusive(() => c.moveToCurrentPool(a, { onProgress: (e) => setRun({ state: "running", progress: e }) }));
      setRun({ state: "done", receipt });
    } catch (e) {
      reportClientError(e);
      const err = e as { code?: string; deposit?: string; withdrawal?: { amount: string; asset: string; counterparty?: string; txHash: string } };
      if (err.code === "MOVE_INCOMPLETE" && err.withdrawal) {
        setRun({ state: "failed", message: privateErrorMessage(e), incomplete: {
          amount: err.withdrawal.amount, asset: err.withdrawal.asset, account: err.withdrawal.counterparty ?? address,
          txHash: err.withdrawal.txHash, unconfirmed: err.deposit === "unconfirmed" } });
      } else {
        setRun({ state: "failed", message: `${privateErrorMessage(e)}${/Nothing was (sent|moved)/.test(privateErrorMessage(e)) ? "" : " Nothing was moved."}` });
      }
    } finally {
      void refresh();
    }
  }, [client, exclusive, refresh, address]);

  if (status.state !== "ready") return <section className="sb-panel md:!p-8"><UnlockPrivate compact /></section>;
  if (run.state === "done") return <MoveDone receipt={run.receipt} />;
  if (held.length === 0 && run.state !== "failed") {
    return (
      <EmptyState icon={<MoveRight size={20} aria-hidden />} title="Nothing to move"
        action={<Link href="/app" className="sb-btn sb-btn-secondary"><ArrowLeft size={16} aria-hidden /> Back to Balance</Link>}>
        This device found no private funds in a previous pool.
      </EmptyState>
    );
  }
  const busy = run.state === "running";
  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="move-title">
      <h2 id="move-title" className="sb-h3">Review the move</h2>
      <p className="m-0 text-[15px] text-ink-2">
        The private pools on Stellar Testnet were updated{PREVIOUS_DEPLOYMENT ? ` (${PREVIOUS_DEPLOYMENT.retiredBecause})` : ""}. Your funds in the previous pool are still yours, but payments now use the updated pool. Notes can&apos;t move between pools directly, so the move takes two steps, and both are public.
      </p>
      {held.length > 1 ? (
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="sb-label">Which funds?</legend>
          {held.map((b) => (
            <label key={b.asset} className="flex items-center gap-2">
              <input type="radio" name="move-asset" checked={asset === b.asset} onChange={() => { setChosen(b.asset); setRun({ state: "idle" }); }} /> {formatAmount(b.amount)} {b.asset}
            </label>
          ))}
        </fieldset>
      ) : null}
      {asset && amount ? (
        <Receipt rows={[
          { label: "Step 1: out of the previous pool to your Stellar account", value: `About ${formatAmount(amount)} ${asset}`, visibility: "public" },
          { label: "Your Stellar account, at both steps", value: <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
          { label: "Step 2: from your account into the updated pool", value: `The same amount, ${asset}`, visibility: "public" },
          { label: "When each step happened", value: "Shown with each transaction", visibility: "public" },
          { label: "Your earlier private payments", value: "Stay private", visibility: "private" },
        ]} />
      ) : null}
      <p className="m-0 text-[14px] text-ink-2" data-testid="move-public-note">
        Anyone can see the amount, your account and the time at both steps, and can link your balance in the previous pool to your balance in the updated pool. Who you paid before stays hidden. Pool fees come out of the amount, so slightly less arrives. Your wallet asks you to approve twice.
      </p>
      {run.state === "running" ? (
        <p className="m-0 flex items-center gap-2 text-[15px]" role="status" aria-live="polite" data-testid="move-progress">
          <Loader2 size={16} className="animate-spin text-mint" aria-hidden /> {run.progress ? moveProgressLabel(run.progress) : "Preparing…"}
        </p>
      ) : null}
      {run.state === "failed" ? (
        run.incomplete ? (
          <div className="sb-alert grid gap-2" data-tone="warning" role="alert" data-testid="move-incomplete">
            <p className="m-0 font-medium">
              {run.incomplete.unconfirmed
                ? `${run.incomplete.amount} ${run.incomplete.asset} left the previous pool. Adding it to the updated pool was sent, but Stellar hasn't confirmed it yet.`
                : `${run.incomplete.amount} ${run.incomplete.asset} is now in your public balance. Nothing was lost.`}
            </p>
            <p className="m-0 text-[14px]">
              {run.incomplete.unconfirmed
                ? "It is either in your public balance or already in your private balance. Check your balance in a few minutes before trying again."
                : `Step 1 is confirmed: the funds left the previous pool for ${shortAddress(run.incomplete.account)}. Step 2, adding them to the updated pool, didn't go through. You can add them privately from your public balance when you're ready.`}
            </p>
            <details className="text-[14px]">
              <summary className="cursor-pointer">Details</summary>
              <p className="mt-2 mb-0">Step 1 transaction: <code className="sb-mono sb-break">{run.incomplete.txHash}</code> <a className="sb-link" href={`https://stellar.expert/explorer/testnet/tx/${run.incomplete.txHash}`} target="_blank" rel="noreferrer">See it on Stellar Expert</a></p>
            </details>
            {run.incomplete.unconfirmed ? null : <div><Link href="/app/shield" className="sb-link text-[14px]"><Plus size={14} aria-hidden /> Add funds privately</Link></div>}
          </div>
        ) : <p className="sb-field-error m-0" role="alert">{run.message}</p>
      ) : null}
      {run.state === "failed" && run.incomplete ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/app" className="sb-btn sb-btn-ghost"><ArrowLeft size={16} aria-hidden /> Back</Link>
          <button type="button" className="sb-btn sb-btn-primary" disabled={!asset || busy} aria-busy={busy} onClick={() => { if (asset) void move(asset); }}>
            <MoveRight size={16} aria-hidden /> Approve in your wallet
          </button>
        </div>
      )}
    </section>
  );
}

function MoveDone({ receipt }: { receipt: MoveReceipt }) {
  return (
    <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="move-done-title" data-testid="move-receipt">
      <h2 id="move-done-title" className="sb-h3">Moved to the updated pool</h2>
      <p className="sb-alert m-0" data-tone="success" role="status">
        Both steps confirmed on Stellar Testnet{localTime(receipt.deposit.confirmedAt) ? ` at ${localTime(receipt.deposit.confirmedAt)}` : ""}.
      </p>
      <dl className="sb-receipt m-0">
        {receipt.rows.map((r) => (
          <div key={r.label} className="sb-receipt-row">
            <dt>{r.label}</dt>
            <dd className="sb-amount break-all">{r.value}</dd>
            <span className="sb-receipt-who">
              <span className={`text-[13px] font-medium ${r.visibility === "private" ? "text-mint" : "text-public"}`}>{r.visibility === "private" ? "Private" : "Public on Stellar"}</span>
            </span>
          </div>
        ))}
      </dl>
      <TransactionDetails rows={[
        { label: "Step 1 confirmed in", ledger: receipt.withdrawal.ledger, txHash: receipt.withdrawal.txHash },
        { label: "Step 2 confirmed in", ledger: receipt.deposit.ledger, txHash: receipt.deposit.txHash },
      ]} />
      <div><Link href="/app" className="sb-link text-[14px]">Back to Balance</Link></div>
    </section>
  );
}
