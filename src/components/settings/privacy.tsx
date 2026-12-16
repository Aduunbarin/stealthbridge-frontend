"use client";
import Link from "next/link";
import { OperationProgress, ConfirmedReceipt, UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { usePrivateReceiving } from "@/components/app/private-receiving";
import { HideSenderToggle, setHideSenderDefault, useHideSender } from "@/components/app/hide-sender";
import { Section } from "@/components/settings/section";

/** Said once, here. Verified against the backend: the relay stores a day-keyed hash of the session with each transaction it signs, and signs only pool withdrawals and private transfers. */
export const RELAY_NOTE = "The StealthBridge relay can see that your signed-in session submitted a transaction; it never sees your keys or amounts in the pool.";

function HideSenderDefault() {
  const [on, setOn] = useHideSender();
  return <HideSenderToggle checked={on} onChange={(v) => { setOn(v); setHideSenderDefault(v); }} />;
}

/** The same switch as on Receive: listing your Stellar address so people can pay it privately. */
function PrivateReceivingSwitch() {
  const { status, mode } = usePrivatePayments();
  const { shielded, error, op, turnOn } = usePrivateReceiving();
  if (mode === "passkey") {
    return <p className="m-0 text-[15px] text-ink-2">Not available with a passkey account. Share your private address from Receive instead.</p>;
  }
  if (status.state !== "ready") return <UnlockPrivate compact />;
  if (error) return <p className="sb-field-error m-0" role="alert">{error}</p>;
  if (!shielded) return <p className="m-0 text-ink-2" role="status">Checking…</p>;
  const on = shielded.registered || !!op.receipt;
  return (
    <div className="grid gap-3">
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" className="mt-1" checked={on} disabled={on || op.busy} onChange={(e) => { if (e.target.checked) turnOn(); }} aria-describedby="private-receiving-hint" />
        <span className="grid gap-1">
          <strong>Private receiving with your Stellar address</strong>
          <span id="private-receiving-hint" className="text-ink-2">
            {on
              ? "On. Stellar publicly lists that your address can receive private payments, and your private receiving key. It doesn't reveal any payment, and it can't be turned off from here."
              : "Off. Turning it on publishes, on Stellar, that your address can receive private payments, and your private receiving key. It doesn't reveal any payment."}
          </span>
        </span>
      </label>
      <OperationProgress event={op.progress} />
      {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
      {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : null}
    </div>
  );
}

/** Only the choices. */
export function Privacy() {
  return (
    <Section id="privacy" title="Privacy">
      <HideSenderDefault />
      <div className="border-t border-line pt-5"><PrivateReceivingSwitch /></div>
      <p className="m-0 border-t border-line pt-5 text-[15px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p>
      <p className="m-0 text-[15px]"><Link href="/privacy" className="sb-link">How privacy works</Link></p>
    </Section>
  );
}
