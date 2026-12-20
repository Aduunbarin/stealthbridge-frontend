"use client";
import { useState, useSyncExternalStore } from "react";

/**
 * "Hide my address": submit a private send or a withdrawal through the
 * StealthBridge relay, so Stellar shows a shared relay address as the sender
 * instead of yours. On by default; the default is kept on this device.
 */
const KEY = "sb:hide-sender";

export function hideSenderDefault(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}

const CHANGED = "sb:hide-sender-changed";

export function setHideSenderDefault(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode: default stays on */ }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(CHANGED, onChange); window.removeEventListener("storage", onChange); };
}

/** The stored default, with a per-payment override that doesn't change it. */
export function useHideSender() {
  const stored = useSyncExternalStore(subscribe, hideSenderDefault, () => true);
  const [override, setOverride] = useState<boolean | null>(null);
  return [override ?? stored, setOverride] as const;
}

/** The SDK's relay failures: the app asks before sending from the user's own address. */
export const isRelayFailure = (code: string | null | undefined) =>
  code === "RELAY_UNAVAILABLE" || code === "RELAY_REFUSED" || code === "RELAY_RATE_LIMITED" || code === "RELAY_TOKENS_EMPTY";

export function HideSenderToggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-3 text-[15px]">
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby="hide-sender-hint" />
      <span className="grid gap-1">
        <strong>Hide my address</strong>
        <span id="hide-sender-hint" className="text-ink-2">
          {checked ? "A shared StealthBridge relay address will appear on Stellar as the sender, not yours." : "Your address will appear on Stellar as the sender."}
        </span>
      </span>
    </label>
  );
}

export function RelayFallback({ busy, onSendFromOwnAddress }: { busy: boolean; onSendFromOwnAddress: () => void }) {
  return (
    <div className="sb-alert grid gap-3" data-tone="warning" data-testid="relay-fallback">
      <p className="m-0"><strong>Send from your own address instead (visible on Stellar)?</strong> The relay that hides your address didn&apos;t take this payment, and nothing was sent. If you continue, Stellar shows your address as the sender. Who you pay and how much stay private.</p>
      <div><button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={onSendFromOwnAddress}>Send from my address</button></div>
    </div>
  );
}
