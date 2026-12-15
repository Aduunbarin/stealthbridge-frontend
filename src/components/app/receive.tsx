"use client";
import { useEffect, useState } from "react";
import { Check, Copy, Link2, Radio } from "lucide-react";
import { AddressDisplay } from "@/components/ui/address-field";
import { Badge } from "@/components/ui/badge";
import type { ShieldedAddress } from "@/lib/private-payments";
import { privateErrorMessage } from "@/lib/private-payments";
import { ConfirmedReceipt, OperationProgress, UnlockPrivate, useOperation, usePrivatePayments } from "@/components/app/private-provider";

/**
 * Receiving details. A sender can pay the Stellar address privately once it
 * is listed in the pool's public key registry (a public step), or pay the
 * private address directly without any listing.
 */
export function Receive({ address }: { address: string }) {
  const [copied, setCopied] = useState<"link" | "private" | null>(null);
  async function copy(kind: "link" | "private", text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(kind); setTimeout(() => setCopied(null), 2000); }
    catch { setCopied(null); }
  }
  const { mode } = usePrivatePayments();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {mode === "passkey" ? (
        <section className="sb-panel grid content-start gap-4 md:!p-8" aria-labelledby="receive-address" data-testid="passkey-receive">
          <h2 id="receive-address" className="sb-section-title">Receiving with a passkey account</h2>
          <p className="m-0 text-[15px] text-ink-2">Share your private address (next to this). People pay it directly, and the ledger doesn&apos;t show that a payment went to you, or how much.</p>
          <p className="m-0 text-[15px] text-ink-2">A passkey account can&apos;t be listed so that people can pay just a Stellar address. That listing is a public step only a wallet can make, so you always share the private address. Your Stellar wallet&apos;s own address is your recovery wallet; payments sent to it are ordinary public Stellar payments.</p>
        </section>
      ) : (
      <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="receive-address">
        <div className="sb-card-row">
          <h2 id="receive-address" className="sb-section-title">Your Stellar address</h2>
          <Badge tone="pending">Stellar Testnet</Badge>
        </div>
        <AddressDisplay address={address} label="Your Stellar address" />
        <div className="flex flex-wrap gap-3">
          <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => void copy("link", `${location.origin}/app/send?to=${address}`)} aria-live="polite">
            {copied === "link" ? <><Check size={15} aria-hidden /> Link copied</> : <><Link2 size={15} aria-hidden /> Copy payment link</>}
          </button>
        </div>
        <p className="m-0 text-[14px] text-ink-2">Payments sent to this address outside the pool are ordinary Stellar payments, visible to anyone.</p>
      </section>
      )}
      <PrivateReceiving copied={copied === "private"} onCopy={(text) => void copy("private", text)} />
    </div>
  );
}

function PrivateReceiving({ copied, onCopy }: { copied: boolean; onCopy: (text: string) => void }) {
  const { status, mode } = usePrivatePayments();
  const op = useOperation();
  const [shielded, setShielded] = useState<ShieldedAddress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { client, exclusive } = usePrivatePayments();
  useEffect(() => {
    if (status.state !== "ready") return;
    let live = true;
    exclusive(() => client().getShieldedAddress()).then((a) => { if (live) setShielded(a); }, (e) => { if (live) setError(privateErrorMessage(e)); });
    return () => { live = false; };
  }, [status.state, client, exclusive, op.receipt]);
  return (
    <section className="sb-panel grid content-start gap-5 md:!p-8" aria-labelledby="receive-private">
      <div className="sb-card-row">
        <h2 id="receive-private" className="sb-section-title">Receiving privately</h2>
        {shielded && mode !== "passkey" ? <Badge tone={shielded.registered ? "private" : "neutral"}>{shielded.registered ? "On" : "Off"}</Badge> : null}
      </div>
      {status.state !== "ready" ? <UnlockPrivate compact /> : error ? <p className="sb-field-error m-0" role="alert">{error}</p> : !shielded ? (
        <p className="m-0 text-ink-2" role="status">Reading your private address…</p>
      ) : (
        <>
          {mode === "passkey" ? null : shielded.registered ? (
            <p className="m-0 text-[15px] text-ink-2">Anyone can pay your Stellar address privately. The ledger doesn&apos;t show that a payment went to you, or how much.</p>
          ) : (
            <div className="grid gap-3">
              <p className="m-0 text-[15px] text-ink-2">Turn on private receiving so people can pay your Stellar address privately. This is a public step: it shows that your address can receive private payments, never what you receive.</p>
              <OperationProgress event={op.progress} />
              {op.error ? <p className="sb-field-error m-0" role="alert">{op.error}</p> : null}
              {op.receipt ? <ConfirmedReceipt receipt={op.receipt} /> : (
                <div><button type="button" className="sb-btn sb-btn-primary" disabled={op.busy} aria-busy={op.busy}
                  onClick={() => void op.run((c, onProgress) => c.register({ onProgress }))}><Radio size={16} aria-hidden /> Turn on private receiving</button></div>
              )}
            </div>
          )}
          <div className="grid gap-2">
            <span className="text-[14px] text-ink-2">{mode === "passkey" ? "Your private address. Share it so payers can pay you directly." : "Or share your private address. Payers can use it without that public step."}</span>
            <code className="sb-mono block max-h-20 overflow-hidden break-all text-[12px] text-ink-3" data-testid="shielded-address">{shielded.value.slice(0, 96)}…</code>
            <div><button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => onCopy(shielded.value)} aria-live="polite">
              {copied ? <><Check size={15} aria-hidden /> Copied</> : <><Copy size={15} aria-hidden /> Copy private address</>}
            </button></div>
          </div>
        </>
      )}
    </section>
  );
}
