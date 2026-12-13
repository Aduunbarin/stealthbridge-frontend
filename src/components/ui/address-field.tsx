"use client";
import { useState } from "react";
import { Check, ClipboardPaste, Copy } from "lucide-react";

/** Read-only address with copy, truncated in the middle on small screens. */
export function AddressDisplay({ address, label }: { address: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setCopied(false); }
  }
  return (
    <div className="sb-receive-address">
      <code className="sb-mono" aria-label={label}>{address}</code>
      <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => void copy()} aria-live="polite">
        {copied ? <><Check size={15} aria-hidden /> Copied</> : <><Copy size={15} aria-hidden /> Copy address</>}
      </button>
    </div>
  );
}

/** Address input with paste; validation stays with the caller. */
export function AddressInput({ id, value, onChange, invalid, describedBy }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean; describedBy?: string }) {
  async function paste() {
    try { onChange((await navigator.clipboard.readText()).trim()); } catch { /* clipboard blocked: typing still works */ }
  }
  return (
    <div className="relative">
      <input id={id} className="sb-input sb-mono !pr-28 !text-[14px]" value={value} onChange={(e) => onChange(e.target.value.trim())}
        spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={4200} placeholder="G… or sbz1:…" aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm absolute right-1 top-1/2 -translate-y-1/2" onClick={() => void paste()}>
        <ClipboardPaste size={15} aria-hidden /> Paste
      </button>
    </div>
  );
}
