"use client";
import { Form } from "@/components/ui/form";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { validAmountInput } from "@/lib/amount-input";
import { AmountInput } from "@/components/ui/amount-input";
import { AssetSelect } from "@/components/ui/asset-select";
import type { PrivateAsset } from "@/lib/private-payments";
import { Receipt } from "@/components/ui/receipt";
import { Stepper } from "@/components/ui/stepper";
import { shortAddress } from "@/components/app-shell";
import { ConfirmedReceipt, OperationProgress, UnlockPrivate, useOperation, usePrivatePayments } from "@/components/app/private-provider";
import { DAILY_LIMIT_TEXT } from "@/lib/passkey-account";
import { RELAY_NOTE } from "@/lib/relay-note";

/** Add funds privately (shield): the deposit itself is public; everything after it is private. */
export function ShieldFlow({ address }: { address: string }) {
  const [step, setStep] = useState(0);
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState<PrivateAsset>("EURC");
  const [touched, setTouched] = useState(false);
  const { status, mode, passkeyAccount } = usePrivatePayments();
  const passkey = mode === "passkey";
  const op = useOperation();
  const error = !amount ? "Enter an amount." : !validAmountInput(amount) ? "Use a positive amount with up to 7 decimals." : "";
  return (
    <section className="sb-panel grid gap-7 md:!p-8" aria-labelledby="shield-step">
      <Stepper steps={["Amount", "Review"]} current={step} />
      <div key={step} className="sb-step-in">
      {step === 0 ? (
        <Form className="grid gap-6" noValidate onSubmit={(e) => { e.preventDefault(); setTouched(true); if (!error) { setTouched(false); setStep(1); } }}>
          <AssetSelect value={asset} onChange={setAsset} />
          <div className="sb-field">
            <label id="shield-step" htmlFor="shield-amount" className="sb-label">How much test {asset} do you want to make private?</label>
            <AmountInput id="shield-amount" value={amount} onChange={setAmount} asset={asset} invalid={touched && !!error} describedBy="shield-hint" />
            <p id="shield-hint" className={touched && error ? "sb-field-error" : "sb-field-hint"}>{touched && error ? error : passkey ? `From your passkey account's public ${asset} balance into the shielded pool. Up to ${DAILY_LIMIT_TEXT}.` : `From your public ${asset} balance into the shielded pool.`}</p>
          </div>
          <div className="flex justify-end"><button type="submit" className="sb-btn sb-btn-primary">Continue <ArrowRight size={16} aria-hidden /></button></div>
        </Form>
      ) : (
        <div className="grid gap-5">
          <h2 id="shield-step" className="sb-h3">Review</h2>
          <Receipt rows={[
            { label: passkey ? "From your passkey account" : "From your address", value: <span className="sb-mono">{shortAddress(passkey ? passkeyAccount ?? address : address)}</span>, visibility: "public" },
            { label: "Amount added", value: `${amount} ${asset}`, visibility: "public" },
            ...(passkey ? [{ label: "Network fee", value: "Paid by StealthBridge on Testnet", visibility: "public" as const }] : []),
          ]} />
          {passkey ? <p className="text-[14px] text-ink-2" data-testid="passkey-limit">Your passkey can add up to {DAILY_LIMIT_TEXT}, and nothing else. The account needs the {asset} first: send test {asset} to it from your Stellar wallet (the account address is under Details on the Balance page).</p> : null}
          <p className="text-[14px] text-ink-2">Adding funds is a public Stellar transaction. Once inside the pool, who you pay and how much stay hidden.</p>
          {status.state !== "ready" ? <UnlockPrivate compact /> : null}
          {passkey ? <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p> : null}
          {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : null}
          <OperationProgress event={op.progress} />
          {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="sb-btn sb-btn-ghost" onClick={() => { op.reset(); setStep(0); }} disabled={op.busy}><ArrowLeft size={16} aria-hidden /> Back</button>
            {op.receipt ? null : (
              <button type="button" className="sb-btn sb-btn-primary" disabled={status.state !== "ready" || op.busy} aria-busy={op.busy}
                onClick={() => void op.run((c, onProgress) => c.shield(asset, amount, { onProgress }))}>
                <ShieldCheck size={16} aria-hidden /> {passkey ? "Approve with your passkey" : "Approve in your wallet"}
              </button>
            )}
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
