"use client";
import { Form } from "@/components/ui/form";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, LogOut, Pencil, Wallet } from "lucide-react";
import { ErrorState } from "@/components/ui/states";
import { loadCustomerProfile, saveCustomerProfile, type ProfileInput } from "@/lib/account-profile";
import { usePrivatePayments } from "@/components/app/private-provider";
import { signedInWithPasskey } from "@/lib/passkey-account";
import { recallWallet, type WalletMemory } from "@/lib/wallet-memory";
import { Section } from "@/components/settings/section";
import { signOut } from "@/components/settings/sign-out";

/** Display name: shown as text, edited in place. */
function DisplayName({ address }: { address: string }) {
  const [load, setLoad] = useState<{ state: "loading" } | { state: "error" } | { state: "ready"; saved: ProfileInput | null }>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    loadCustomerProfile(address, ctl.signal).then((v) => {
      if (ctl.signal.aborted) return;
      const saved = v.profile ? { display_name: v.profile.display_name, use_case: v.profile.use_case, residence_country: v.profile.residence_country } : null;
      setLoad({ state: "ready", saved }); setName(saved?.display_name ?? "");
    }).catch(() => { if (!ctl.signal.aborted) setLoad({ state: "error" }); });
    return () => ctl.abort();
  }, [address, revision]);
  const valid = name.trim() === name && name.length > 0 && [...name].length <= 80 && !/[<>\u0000-\u001f\u007f]/.test(name);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (load.state !== "ready" || !valid || busy) return;
    setBusy(true); setError(""); setDone(false);
    try {
      // The backend keeps two older self-reported fields; they are carried over unchanged.
      const next = { display_name: name, use_case: load.saved?.use_case ?? "personal", residence_country: load.saved?.residence_country ?? null };
      await saveCustomerProfile(address, next);
      setLoad({ state: "ready", saved: next }); setEditing(false); setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Your name couldn't be saved."); }
    finally { setBusy(false); }
  }
  if (load.state === "loading") return <span className="sb-skeleton block h-12" role="status" aria-label="Loading your profile" />;
  if (load.state === "error") return <ErrorState title="Your profile couldn't be loaded." onRetry={() => { setLoad({ state: "loading" }); setRevision((n) => n + 1); }}>Nothing was changed.</ErrorState>;
  const saved = load.saved?.display_name ?? "";
  return editing || !saved ? (
    <Form className="grid gap-3" onSubmit={(e) => void submit(e)}>
      <label className="sb-field">
        <span>Display name</span>
        <input className="sb-input" value={name} maxLength={80} autoComplete="nickname" onChange={(e) => { setName(e.target.value); setDone(false); }} />
        <span className="sb-field-hint">Shown to you and your business teammates. Not your legal name.</span>
      </label>
      <div className="sb-form-actions">
        <button type="submit" className="sb-btn sb-btn-primary" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</button>
        {saved ? <button type="button" className="sb-btn sb-btn-ghost" onClick={() => { setEditing(false); setName(saved); setError(""); }}>Cancel</button> : null}
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Form>
  ) : (
    <div className="grid gap-1">
      <span className="text-[14px] text-ink-2">Display name</span>
      <div className="flex flex-wrap items-center gap-3">
        <strong className="text-[17px]">{saved}</strong>
        <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => { setEditing(true); setDone(false); }}><Pencil size={14} aria-hidden /> Edit</button>
        {done ? <span role="status" className="sb-saved"><Check size={15} aria-hidden /> Saved</span> : null}
      </div>
    </div>
  );
}

/** Who you are here: display name, the wallet you signed in with, switching and signing out. */
export function Account({ address }: { address: string }) {
  const router = useRouter();
  const { mode } = usePrivatePayments();
  const [wallet, setWallet] = useState<WalletMemory | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const t = setTimeout(() => setWallet(recallWallet(address)), 0); return () => clearTimeout(t); }, [address]);
  async function leave() {
    setBusy(true); setError("");
    try { await signOut(router); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't sign out."); setBusy(false); }
  }
  return (
    <Section id="account" title="Account">
      <DisplayName address={address} />
      <dl className="sb-details !mt-0">
        <dt>{mode === "passkey" ? "Signed in with" : "Wallet"}</dt><dd>{signedInWithPasskey(address) ? "Your passkey" : wallet === undefined ? <span className="sb-skeleton inline-block h-5 w-24" /> : wallet ? wallet.name : <span className="text-ink-2">Not recorded on this device. Sign in again to check it.</span>}</dd>
        <dt>Address</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <code className="sb-mono sb-break">{address}</code>
          <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => { void navigator.clipboard.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setCopied(false)); }}>
            {copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
          </button>
        </dd>
      </dl>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => void leave()}><Wallet size={16} aria-hidden /> Switch account</button>
        <button type="button" className="sb-btn sb-btn-ghost" disabled={busy} onClick={() => void leave()}><LogOut size={16} aria-hidden /> Sign out</button>
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Section>
  );
}
