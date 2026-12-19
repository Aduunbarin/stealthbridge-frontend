"use client";
import { Form } from "@/components/ui/form";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Send } from "lucide-react";
import { canonicalStellarAccountAddress } from "@/lib/stellar-address";
import { validAmountInput } from "@/lib/amount-input";
import { AddressInput } from "@/components/ui/address-field";
import { AmountInput } from "@/components/ui/amount-input";
import { AssetSelect } from "@/components/ui/asset-select";
import type { PrivateAsset } from "@/lib/private-payments";
import { Receipt } from "@/components/ui/receipt";
import { Stepper } from "@/components/ui/stepper";
import { shortAddress } from "@/components/app-shell";
import { ConfirmedReceipt, OperationProgress, UnlockPrivate, useOperation, usePrivatePayments } from "@/components/app/private-provider";
import { RELAY_NOTE } from "@/lib/relay-note";
import { HideSenderToggle, RelayFallback, isRelayFailure, useHideSender } from "@/components/app/hide-sender";

/** A private address as the SDK formats it: `sbz1:<note key hex>:<encryption key hex>`. */
const SHIELDED = /^sbz1:[0-9a-f]{64}:[0-9a-f]{64,4096}$/;

const STEPS = ["Recipient", "Amount", "Review"] as const;

/**
 * Send privately: recipient, amount, review, approve. The review states what
 * stays private and what is public. The proof is built in this browser; the
 * payment counts as sent only once Stellar confirms it.
 */
export function SendFlow({ address, initialTo = "" }: { address: string; initialTo?: string }) {
  const [step, setStep] = useState(0);
  const [to, setTo] = useState(initialTo);
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState<PrivateAsset>("EURC");
  const [touched, setTouched] = useState(false);
  const { status, mode } = usePrivatePayments();
  const passkey = mode === "passkey";
  const op = useOperation();
  const [chosenHide, setHideSender] = useHideSender();
  // A passkey account can't pay network fees: its payments always go through the relay.
  const hideSender = passkey || chosenHide;
  const recipient = useMemo(() => canonicalStellarAccountAddress(to) ?? (SHIELDED.test(to) ? to : null), [to]);
  const recipientError = !to ? "Enter the recipient's Stellar address or private address." : !recipient ? "Enter a Stellar account (G…) or a private address (sbz1:…)." : recipient === address ? "That's your own address." : "";
  const amountError = !amount ? "Enter an amount." : !validAmountInput(amount) ? "Use a positive amount with up to 7 decimals." : "";
  const send = (hide: boolean) => void op.run((c, onProgress) => c.sendPrivately(recipient ?? "", asset, amount, { onProgress, hideSender: hide }));

  function next() {
    setTouched(true);
    if (step === 0 && recipientError) return;
    if (step === 1 && amountError) return;
    setTouched(false);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  return (
    <section className="sb-panel grid gap-7 md:!p-8" aria-labelledby="send-step">
      <Stepper steps={STEPS} current={step} />
      <Form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (step < 2) next(); }} noValidate>
        <div key={step} className="sb-step-in">
        {step === 0 ? (
          <div className="sb-field">
            <label id="send-step" htmlFor="recipient" className="sb-label">Who are you paying?</label>
            <AddressInput id="recipient" value={to} onChange={setTo} invalid={touched && !!recipientError} describedBy="recipient-hint" />
            <p id="recipient-hint" className={touched && recipientError ? "sb-field-error" : "sb-field-hint"}>
              {touched && recipientError ? recipientError : "Their Stellar address (they must have turned on private receiving) or their private address. Only you and they will know this payment went to them."}
            </p>
          </div>
        ) : step === 1 ? (
          <div className="grid gap-5">
          <AssetSelect value={asset} onChange={setAsset} />
          <div className="sb-field">
            <label id="send-step" htmlFor="amount" className="sb-label">How much?</label>
            <AmountInput id="amount" value={amount} onChange={setAmount} asset={asset} invalid={touched && !!amountError} describedBy="amount-hint" />
            <p id="amount-hint" className={touched && amountError ? "sb-field-error" : "sb-field-hint"}>
              {touched && amountError ? amountError : "Paid from your private balance. The amount stays hidden on the ledger."}
            </p>
          </div>
          </div>
        ) : (
          <div className="grid gap-5">
            <h2 id="send-step" className="sb-h3">Review your private payment</h2>
            <div>
              <span className="text-[14px] text-ink-2">You send</span>
              <p className="sb-amount sb-amount-lg mt-1">{amount} <span className="text-[18px] text-ink-2">{asset}</span></p>
            </div>
            <Receipt rows={[
              { label: "To", value: <span className="sb-mono">{recipient?.startsWith("sbz1:") ? `${recipient.slice(0, 14)}…` : shortAddress(recipient ?? "")}</span>, visibility: "private" },
              { label: "Amount", value: `${amount} ${asset}`, visibility: "private" },
              hideSender
                ? { label: "Shown on Stellar as the sender", value: "A shared StealthBridge relay address, not yours", visibility: "public" }
                : { label: "From your address", value: <span className="sb-mono">{shortAddress(address)}</span>, visibility: "public" },
            ]} />
            {passkey ? null : <HideSenderToggle checked={hideSender} onChange={(v) => { op.reset(); setHideSender(v); }} disabled={op.busy || !!op.receipt} />}
            <p className="text-[14px] text-ink-2" data-testid="send-visibility">
              {hideSender
                ? "A shared StealthBridge relay address will appear on Stellar, not yours. Anyone can see that a private payment was made, and when. Not by whom, to whom, or how much."
                : "Anyone can see that your address made a private payment, and when. Not to whom, and not how much."}
            </p>
            {hideSender && !op.receipt ? <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p> : null}
            {status.state !== "ready" ? <UnlockPrivate compact /> : null}
            {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : null}
            <OperationProgress event={op.progress} />
            {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
            {!passkey && isRelayFailure(op.errorCode) ? <RelayFallback busy={op.busy} onSendFromOwnAddress={() => { setHideSender(false); send(false); }} /> : null}
          </div>
        )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {step > 0 ? (
            <button type="button" className="sb-btn sb-btn-ghost" disabled={op.busy} onClick={() => { op.reset(); setStep((s) => s - 1); }}><ArrowLeft size={16} aria-hidden /> Back</button>
          ) : <span />}
          {step < 2 ? (
            <button type="submit" className="sb-btn sb-btn-primary">Continue <ArrowRight size={16} aria-hidden /></button>
          ) : op.receipt ? null : (
            <button type="button" className="sb-btn sb-btn-primary" disabled={status.state !== "ready" || op.busy} aria-busy={op.busy} aria-describedby="send-step"
              onClick={() => send(hideSender)}>
              <Send size={16} aria-hidden /> Approve and send privately
            </button>
          )}
        </div>
      </Form>
    </section>
  );
}
