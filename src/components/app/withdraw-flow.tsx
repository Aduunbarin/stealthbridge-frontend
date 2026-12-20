"use client";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { Form } from "@/components/ui/form";
import { AddressInput } from "@/components/ui/address-field";
import { Stepper } from "@/components/ui/stepper";
import { canonicalStellarAccountAddress } from "@/lib/stellar-address";
import { checkRecipient } from "@/lib/recipient-check";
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
 * Move funds out of the shielded pool to a Stellar account. A withdrawal is
 * public: the destination and the amount show on the ledger. A wallet session
 * withdraws to its own address; a passkey account asks where to every time.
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
  const [to, setTo] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [missing, setMissing] = useState("");
  const destination = passkey ? canonicalStellarAccountAddress(to) : address;
  const toError = !passkey ? "" : !to.trim() ? "Enter the Stellar address to pay out to." : !destination ? "Enter a Stellar account address. It starts with G."
    : missing === destination ? "This account isn't on Stellar Testnet yet. Fund it first, then try again." : "";
  const withdraw = (hide: boolean) => void op.run((c, onProgress) => c.withdraw(destination ?? "", asset, amount, { onProgress, hideSender: hide }));
  const held = data.balances?.private.find((b) => b.asset === asset)?.amount ?? null;
  const error = !amount ? "Enter an amount." : !validAmountInput(amount) ? "Use a positive amount with up to 7 decimals." : "";
  const linkabilityWarning = status.state === "ready" && !error && matchesRecentDeposit(data.receipts, asset, amount);
  async function review() {
    setTouched(true);
    if (error || toError || !destination) return;
    setChecking(true);
    const found = await checkRecipient(destination);
    setChecking(false);
    // Unavailable isn't missing: the withdrawal itself still fails safely if the account can't receive.
    if (found === "missing") { setMissing(destination); return; }
    setTouched(false);
    setReviewing(true);
  }
  const fields = (
    <>
      <AssetSelect value={asset} onChange={(a) => { op.reset(); setAsset(a); }} />
      <div className="sb-field">
        <label htmlFor="withdraw-amount" className="sb-label">How much {asset}?</label>
        <AmountInput id="withdraw-amount" value={amount} onChange={(v) => { op.reset(); setAmount(v); }} asset={asset} invalid={touched && !!error} describedBy="withdraw-hint" />
        <p id="withdraw-hint" className={touched && error ? "sb-field-error" : "sb-field-hint"}>
          {touched && error ? error : held !== null ? `Private ${asset} on this device: ${held}. The pool fee comes out of your private balance.` : passkey ? "From your private balance to a Stellar account you choose." : "From your private balance to your own Stellar account."}
        </p>
      </div>
    </>
  );
  const edgeWarning = (
      <div aria-live="polite">
        {linkabilityWarning ? <p className="m-0 text-[14px] text-ink-2" role="status" data-testid="withdraw-edge-warning"><strong>Privacy guidance:</strong> This is similar to a recent deposit on this device. People watching the public ledger may connect the two. Consider waiting, choosing a different rounded amount, or keeping funds private. None of these guarantees that the two steps cannot be linked.</p> : null}
      </div>
  );
  if (passkey && !reviewing) return (
    <section className="sb-panel grid gap-7 md:!p-8" aria-labelledby="withdraw-title">
      <h2 id="withdraw-title" className="sb-h3">Move to a public balance</h2>
      <Stepper steps={["Amount and address", "Review"]} current={0} />
      {status.state !== "ready" ? <UnlockPrivate compact /> : null}
      <Form className="grid gap-6" noValidate onSubmit={(e) => { e.preventDefault(); void review(); }}>
        {fields}
        <div className="sb-field">
          <label htmlFor="withdraw-to" className="sb-label">Which Stellar address should receive it?</label>
          <AddressInput id="withdraw-to" value={to} onChange={setTo} invalid={touched && !!toError} describedBy="withdraw-to-hint" />
          <p id="withdraw-to-hint" className={touched && toError ? "sb-field-error" : "sb-field-hint"}>{touched && toError ? toError : `An account that can already hold ${asset}. The address and the amount will be public.`}</p>
        </div>
        {edgeWarning}
        <div className="flex justify-end"><button type="submit" className="sb-btn sb-btn-primary" disabled={checking} aria-busy={checking}>{checking ? "Checking the address…" : "Continue"} <ArrowRight size={16} aria-hidden /></button></div>
      </Form>
    </section>
  );
  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="withdraw-title">
      <h2 id="withdraw-title" className="sb-h3">{passkey ? "Review" : "Move to your public balance"}</h2>
      {passkey ? <Stepper steps={["Amount and address", "Review"]} current={1} /> : null}
      {status.state !== "ready" ? <UnlockPrivate compact /> : null}
      {passkey ? null : fields}
      {edgeWarning}
      {passkey && destination === address ? <p className="m-0 text-[14px] text-ink-2" role="status" data-testid="withdraw-link-note"><strong>Privacy guidance:</strong> This is the wallet you signed in with. Stellar publicly shows it as your passkey account&apos;s recovery wallet, so people can connect this withdrawal to the deposits that account made. An address you haven&apos;t used with it is harder to connect.</p> : null}
      <Receipt rows={[
        { label: passkey ? "To" : "To your address", value: passkey ? <span className="sb-mono break-all">{destination}</span> : <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
        { label: "Amount", value: amount ? `${amount} ${asset}` : "—", visibility: "public" },
        { label: "Submitted by", value: hideSender ? "A shared StealthBridge relay address" : <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
      ]} />
      {passkey ? (
        <p className="m-0 text-[14px] text-ink-2" data-testid="passkey-relay-note">Withdrawals from a passkey account are always submitted by the StealthBridge relay, because the account can&apos;t pay network fees.</p>
      ) : <HideSenderToggle checked={hideSender} onChange={(v) => { op.reset(); setHideSender(v); }} disabled={op.busy || !!op.receipt} />}
      <p className="m-0 text-[14px] text-ink-2">Moving funds out of the pool is public: anyone can see {passkey ? "that this address" : "your address"} received this amount. Which private payment it came from stays hidden.{hideSender && !passkey ? " With Hide my address on, the relay submits it, so your address appears only as the one receiving." : ""}</p>
      {hideSender && !op.receipt ? <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p> : null}
      {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : null}
      <OperationProgress event={op.progress} />
      {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
      {!passkey && isRelayFailure(op.errorCode) ? <RelayFallback busy={op.busy} onSendFromOwnAddress={() => { setHideSender(false); withdraw(false); }} /> : null}
      {op.receipt ? null : (
        <div className={`flex flex-wrap items-center gap-3 ${passkey ? "justify-between" : "justify-end"}`}>
          {passkey ? <button type="button" className="sb-btn sb-btn-ghost" disabled={op.busy} onClick={() => { op.reset(); setReviewing(false); }}><ArrowLeft size={16} aria-hidden /> Back</button> : null}
          <button type="button" className="sb-btn sb-btn-primary" disabled={status.state !== "ready" || op.busy} aria-busy={op.busy}
            onClick={() => { setTouched(true); if (!error) withdraw(hideSender); }}>
            <ArrowUpRight size={16} aria-hidden /> {passkey ? "Move to public balance" : "Approve in your wallet"}
          </button>
        </div>
      )}
    </section>
  );
}
