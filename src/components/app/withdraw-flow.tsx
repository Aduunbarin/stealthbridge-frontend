"use client";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { validAmountInput } from "@/lib/amount-input";
import { matchesRecentDeposit } from "@/lib/edge-linkability";
import { AmountInput } from "@/components/ui/amount-input";
import { AssetSelect } from "@/components/ui/asset-select";
import { Receipt } from "@/components/ui/receipt";
import type { PrivateAsset } from "@/lib/private-payments";
import { shortAddress } from "@/components/app-shell";
import { RELAY_NOTE } from "@/lib/relay-note";
import { HideSenderToggle, RelayFallback, isRelayFailure, useHideSender } from "@/components/app/hide-sender";
import { ConfirmedReceipt, OperationProgress, UnlockPrivate, useOperation, usePrivatePayments } from "@/components/app/private-provider";

/**
 * Move funds out of the shielded pool to the user's own Stellar account. A
 * withdrawal is public: the destination and the amount show on the ledger.
 */
export function WithdrawFlow({ address }: { address: string }) {
  const { status, data, mode } = usePrivatePayments();
  const passkey = mode === "passkey";
  const op = useOperation();
  const [asset, setAsset] = useState<PrivateAsset>("EURC");
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [chosenHide, setHideSender] = useHideSender();
  // A passkey account can't pay network fees: its withdrawals always go through the relay.
  const hideSender = passkey || chosenHide;
  const withdraw = (hide: boolean) => void op.run((c, onProgress) => c.withdraw(address, asset, amount, { onProgress, hideSender: hide }));
  const held = data.balances?.private.find((b) => b.asset === asset)?.amount ?? null;
  const error = !amount ? "Enter an amount." : !validAmountInput(amount) ? "Use a positive amount with up to 7 decimals." : "";
  const linkabilityWarning = status.state === "ready" && !error && matchesRecentDeposit(data.receipts, asset, amount);
  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="withdraw-title">
      <h2 id="withdraw-title" className="sb-h3">Move to your public balance</h2>
      {status.state !== "ready" ? <UnlockPrivate compact /> : null}
      <AssetSelect value={asset} onChange={(a) => { op.reset(); setAsset(a); }} />
      <div className="sb-field">
        <label htmlFor="withdraw-amount" className="sb-label">How much {asset}?</label>
        <AmountInput id="withdraw-amount" value={amount} onChange={(v) => { op.reset(); setAmount(v); }} asset={asset} invalid={touched && !!error} describedBy="withdraw-hint" />
        <p id="withdraw-hint" className={touched && error ? "sb-field-error" : "sb-field-hint"}>
          {touched && error ? error : held !== null ? `Private ${asset} on this device: ${held}. The pool fee comes out of your private balance.` : "From your private balance to your own Stellar account."}
        </p>
      </div>
      <div aria-live="polite">
        {linkabilityWarning ? <p className="m-0 text-[14px] text-ink-2" role="status" data-testid="withdraw-edge-warning"><strong>Privacy guidance:</strong> This is similar to a recent deposit on this device. People watching the public ledger may connect the two. Consider waiting, choosing a different rounded amount, or keeping funds private. None of these guarantees that the two steps cannot be linked.</p> : null}
      </div>
      <Receipt rows={[
        { label: passkey ? "To your Stellar wallet" : "To your address", value: <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
        { label: "Amount", value: amount ? `${amount} ${asset}` : "—", visibility: "public" },
        { label: "Submitted by", value: hideSender ? "A shared StealthBridge relay address" : <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
      ]} />
      {passkey ? (
        <p className="m-0 text-[14px] text-ink-2" data-testid="passkey-relay-note">Withdrawals from a passkey account are always submitted by the StealthBridge relay, because the account can&apos;t pay network fees.</p>
      ) : <HideSenderToggle checked={hideSender} onChange={(v) => { op.reset(); setHideSender(v); }} disabled={op.busy || !!op.receipt} />}
      <p className="m-0 text-[14px] text-ink-2">Moving funds out of the pool is public: anyone can see your address received this amount. Which private payment it came from stays hidden.{hideSender ? " With Hide my address on, the relay submits it, so your address appears only as the one receiving." : ""}</p>
      {hideSender && !op.receipt ? <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p> : null}
      {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : null}
      <OperationProgress event={op.progress} />
      {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
      {!passkey && isRelayFailure(op.errorCode) ? <RelayFallback busy={op.busy} onSendFromOwnAddress={() => { setHideSender(false); withdraw(false); }} /> : null}
      {op.receipt ? null : (
        <div className="flex justify-end">
          <button type="button" className="sb-btn sb-btn-primary" disabled={status.state !== "ready" || op.busy} aria-busy={op.busy}
            onClick={() => { setTouched(true); if (!error) withdraw(hideSender); }}>
            <ArrowUpRight size={16} aria-hidden /> {passkey ? "Move to public balance" : "Approve in your wallet"}
          </button>
        </div>
      )}
    </section>
  );
}
