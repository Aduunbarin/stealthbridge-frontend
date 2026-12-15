"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Download, EyeOff, Fingerprint, KeyRound, LogOut, Network, RefreshCw, Trash2, Upload, UserRound, Wallet } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/states";
import { loadCustomerProfile, saveCustomerProfile, type ProfileInput } from "@/lib/account-profile";
import { loadFeatureStatus, type FeatureStatus } from "@/lib/features";
import Link from "next/link";
import { BOOTNODE_URL, privateErrorMessage } from "@/lib/private-payments";
import { UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { HideSenderToggle, setHideSenderDefault, useHideSender } from "@/components/app/hide-sender";
import { disconnectStellarWallet } from "@/lib/stellar-wallets";
import { forgetWallet, recallWallet, type WalletMemory } from "@/lib/wallet-memory";
import { AddressDisplay } from "@/components/ui/address-field";
import { DAILY_LIMIT_TEXT, accountErrorMessage, findAccount, keyBackup, replacePasskey, saveFile, setAccountMode } from "@/lib/passkey-account";
import { walletSigner } from "@/lib/stellar-wallets";
import { reportClientError } from "@/lib/error-report";
import type { PasskeyAccountRecord } from "@stealthbridge/sdk/passkey";

function Section({ id, Icon, title, children }: { id: string; Icon: typeof Wallet; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="sb-panel grid gap-5 md:!p-8 scroll-mt-24" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="sb-section-title flex items-center gap-2"><Icon size={18} className="text-mint" aria-hidden /> {title}</h2>
      {children}
    </section>
  );
}

async function signOut(router: ReturnType<typeof useRouter>) {
  const res = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw Error("Couldn't sign out. Try again.");
  forgetWallet();
  await disconnectStellarWallet();
  router.replace("/login");
  router.refresh();
}

function Account({ address }: { address: string }) {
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
    <Section id="account" Icon={Wallet} title="Account">
      <dl className="sb-details !mt-0">
        <dt>{mode === "passkey" ? "Recovery wallet" : "Wallet"}</dt><dd>{wallet === undefined ? <span className="sb-skeleton inline-block h-5 w-24" /> : wallet ? wallet.name : <span className="text-ink-2">Not recorded on this device. Sign in again to check it.</span>}</dd>
        <dt>Address</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <code className="sb-mono sb-break">{address}</code>
          <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => { void navigator.clipboard.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setCopied(false)); }}>
            {copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
          </button>
        </dd>
        <dt>Private keys</dt>
        <dd>{mode === "passkey" ? "Come from your passkey, or are kept on this device. See Passkey account." : wallet === undefined ? null : wallet === null ? <span className="text-ink-2">Sign in again so we can check what your wallet supports.</span> :
          wallet.signsMessages ? "Creates your private keys by signing a message. The same wallet account gives the same keys on any device." :
          "Uses a private key stored on this device, because this wallet can't sign messages. Keep a backup."}</dd>
      </dl>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => void leave()}><Wallet size={16} aria-hidden /> Switch wallet</button>
        <button type="button" className="sb-btn sb-btn-ghost" disabled={busy} onClick={() => void leave()}><LogOut size={16} aria-hidden /> Sign out</button>
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Section>
  );
}

/** Passkey account: which account pays, its limits, switching, and recovery with the guardian wallet. */
function PasskeyAccount({ address }: { address: string }) {
  const { mode } = usePrivatePayments();
  const [record, setRecord] = useState<PasskeyAccountRecord | null | undefined>(undefined);
  const [replacing, setReplacing] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<"" | "backup" | "replace">("");
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => { let live = true; findAccount(address).then((r) => { if (live) setRecord(r); }, () => { if (live) setRecord(null); }); return () => { live = false; }; }, [address]);
  // The private client holds one connection; switching reloads the page so nothing stays connected to the other account.
  const switchTo = (m: "wallet" | "passkey") => { setAccountMode(address, m); window.location.reload(); };
  async function backup(e: FormEvent) {
    e.preventDefault();
    if (!record) return;
    setMessage(null);
    if (passphrase.length < 12) { setMessage({ tone: "danger", text: "Use a passphrase of at least 12 characters." }); return; }
    setBusy("backup");
    try { saveFile(await keyBackup(record, passphrase), `stealthbridge-keys-${new Date().toISOString().slice(0, 10)}.json`); setSaved(true); }
    catch (err) { setMessage({ tone: "danger", text: accountErrorMessage(err, "replace") }); }
    finally { setBusy(""); }
  }
  async function replace() {
    if (!record) return;
    setBusy("replace"); setMessage(null);
    try {
      await replacePasskey(record, walletSigner(address).signer);
      setReplacing(false); setSaved(false); setPassphrase("");
      setMessage({ tone: "success", text: "Your passkey was replaced on Stellar. The new passkey now approves adding funds; the old one no longer works. On another device, a replaced passkey can't open this account from the passkey alone yet: use this device, and keep your backup file." });
    } catch (err) {
      console.error("replace passkey failed", (err as { code?: string })?.code, (err as Error)?.message);
      reportClientError(err);
      setMessage({ tone: "danger", text: accountErrorMessage(err, "replace") });
    } finally { setBusy(""); }
  }
  return (
    <Section id="passkey" Icon={Fingerprint} title="Passkey account">
      {record === undefined ? <span className="sb-skeleton block h-12" role="status" aria-label="Checking this device" /> : record === null ? (
        <div className="grid gap-3">
          <p className="sb-body m-0">Pay with a passkey on this device instead of approving each deposit in a wallet. Your Stellar wallet stays your recovery key.</p>
          <div><Link href="/app/passkey/new" className="sb-btn sb-btn-secondary"><Fingerprint size={16} aria-hidden /> Create or open a passkey account</Link></div>
        </div>
      ) : (
        <>
          <dl className="sb-details !mt-0">
            <dt>Paying with</dt><dd>{mode === "passkey" ? "Your passkey account" : "Your Stellar wallet"}</dd>
            <dt>Passkey can</dt><dd>Only add funds to your private balance, up to {DAILY_LIMIT_TEXT}.</dd>
            <dt>Recovery wallet</dt><dd className="text-ink-2">The wallet you signed in with. It can only replace the passkey.</dd>
            <dt>Private keys</dt><dd className="text-ink-2">{record.keySource === "passkey-prf" ? "Come from your passkey." : "Kept on this device only. Keep your backup file."}</dd>
          </dl>
          <details className="text-[15px]"><summary className="cursor-pointer text-ink-2">Details</summary><div className="mt-3"><AddressDisplay address={record.address} label="Your passkey account address" /></div></details>
          <div className="flex flex-wrap gap-3">
            {mode === "passkey"
              ? <button type="button" className="sb-btn sb-btn-secondary" onClick={() => switchTo("wallet")}><Wallet size={16} aria-hidden /> Pay with my Stellar wallet instead</button>
              : <button type="button" className="sb-btn sb-btn-secondary" onClick={() => switchTo("passkey")}><Fingerprint size={16} aria-hidden /> Pay with my passkey account</button>}
            <button type="button" className="sb-btn sb-btn-ghost" disabled={busy !== ""} onClick={() => { setMessage(null); setReplacing((v) => !v); }}>Replace the passkey with my recovery wallet</button>
          </div>
          {replacing ? (
            <form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void backup(e)} noValidate data-testid="replace-passkey">
              <p className="m-0 text-[15px] text-ink-2">Use this if the passkey is lost or compromised. You create a new passkey here and your recovery wallet approves the change once. The old passkey stops working. Its private keys go with it, so save a backup first.</p>
              <div className="sb-field"><label htmlFor="replace-pass" className="sb-label">Passphrase for the backup file</label>
                <input id="replace-pass" type="password" className="sb-input" autoComplete="new-password" value={passphrase} onChange={(e) => { setPassphrase(e.target.value); setSaved(false); }} />
                <p className="sb-field-hint">At least 12 characters. Without it the file can&apos;t be opened.</p></div>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className="sb-btn sb-btn-secondary" disabled={busy !== ""}><Download size={16} aria-hidden /> {saved ? "Download again" : "Encrypt and download"}</button>
                <button type="button" className="sb-btn sb-btn-primary" disabled={!saved || busy !== ""} aria-busy={busy === "replace"} onClick={() => void replace()}>{busy === "replace" ? "Approve in your wallet…" : "Create a new passkey and replace"}</button>
                <button type="button" className="sb-btn sb-btn-ghost" disabled={busy === "replace"} onClick={() => setReplacing(false)}>Cancel</button>
              </div>
            </form>
          ) : null}
        </>
      )}
      {message ? <p className="sb-alert m-0" data-tone={message.tone} role={message.tone === "danger" ? "alert" : "status"}>{message.text}</p> : null}
    </Section>
  );
}

function Keys() {
  const { status, client, exclusive } = usePrivatePayments();
  const ready = status.state === "ready";
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined);
  const [mode, setMode] = useState<"idle" | "backup" | "restore" | "forget">("idle");
  const [passphrase, setPassphrase] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    exclusive(() => client().lastBackupAt()).then((at) => { if (live) setLastBackup(at); }, () => { if (live) setLastBackup(null); });
    return () => { live = false; };
  }, [ready, client, exclusive]);
  async function act(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true); setMessage(null);
    try {
      await exclusive(async () => {
      const c = client();
      if (mode === "backup") {
        if (passphrase.length < 12) throw Object.assign(new Error(), { code: "INVALID_INPUT", message: "Use a passphrase of at least 12 characters." });
        const blob = await c.backupKeys(passphrase);
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement("a"), { href: url, download: `stealthbridge-keys-${new Date().toISOString().slice(0, 10)}.json` });
        a.click(); URL.revokeObjectURL(url);
        setLastBackup(await c.lastBackupAt());
        setMessage({ tone: "success", text: "Backup downloaded. Keep the file and the passphrase somewhere safe and separate." });
      } else if (mode === "restore") {
        if (!file) throw Object.assign(new Error(), { code: "INVALID_INPUT", message: "Choose your backup file." });
        await c.restoreKeys(file, passphrase);
        setMessage({ tone: "success", text: "Keys restored on this device. Check your balance for your private funds." });
      } else if (mode === "forget") {
        await c.forgetKeys();
        setMessage({ tone: "success", text: "Private keys, notes and receipts were removed from this device." });
      }
      });
      setMode("idle"); setPassphrase(""); setFile(null);
    } catch (err) {
      setMessage({ tone: "danger", text: privateErrorMessage(err) });
    } finally { setBusy(false); }
  }
  return (
    <Section id="keys" Icon={KeyRound} title="Private keys and recovery">
      <p className="sb-body">Your private keys let you see and spend what you hold in the shielded pool. They stay on this device; StealthBridge never has them.</p>
      {!ready ? <UnlockPrivate compact /> : (
        <>
          <dl className="sb-details !mt-0"><dt>Last backed up</dt><dd className="text-ink-2">{lastBackup === undefined ? "Checking…" : lastBackup ? new Date(lastBackup).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Never"}</dd></dl>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => { setMessage(null); setMode("backup"); }}><Download size={16} aria-hidden /> Download backup</button>
            <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => { setMessage(null); setMode("restore"); }}><Upload size={16} aria-hidden /> Restore from backup</button>
            <button type="button" className="sb-btn sb-btn-danger sb-btn-wrap" disabled={busy} onClick={() => { setMessage(null); setMode("forget"); }}><Trash2 size={16} aria-hidden /> Remove private keys from this device</button>
          </div>
          {mode === "backup" || mode === "restore" ? (
            <form className="grid gap-4" onSubmit={(e) => void act(e)}>
              {mode === "restore" ? (
                <div className="sb-field"><label htmlFor="backup-file" className="sb-label">Backup file</label>
                  <input id="backup-file" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
              ) : null}
              <div className="sb-field"><label htmlFor="backup-pass" className="sb-label">Passphrase</label>
                <input id="backup-pass" type="password" className="sb-input" autoComplete={mode === "backup" ? "new-password" : "current-password"} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
                <p className="sb-field-hint">{mode === "backup" ? "At least 12 characters. Without it the file can't be opened, by you or anyone else." : "The passphrase you chose when you made the backup."}</p></div>
              <div className="flex gap-3"><button type="submit" className="sb-btn sb-btn-primary" disabled={busy}>{mode === "backup" ? "Encrypt and download" : "Restore"}</button>
                <button type="button" className="sb-btn sb-btn-ghost" onClick={() => setMode("idle")}>Cancel</button></div>
            </form>
          ) : mode === "forget" ? (
            <div className="sb-alert grid gap-3" data-tone="danger" role="alertdialog" aria-label="Remove private keys">
              <span>Remove your private keys, notes and receipts from this device? Without a backup you lose access to private funds that only this device can open.</span>
              <div className="flex gap-3"><button type="button" className="sb-btn sb-btn-danger" disabled={busy} onClick={() => void act()}>Remove from this device</button>
                <button type="button" className="sb-btn sb-btn-ghost" onClick={() => setMode("idle")}>Keep them</button></div>
            </div>
          ) : null}
          {message ? <p className="sb-alert m-0" data-tone={message.tone} role={message.tone === "danger" ? "alert" : "status"}>{message.text}</p> : null}
        </>
      )}
      <p className="text-[14px] text-ink-2">Removing them without a backup means losing access to private funds that only this device can open.</p>
    </Section>
  );
}

function HideSenderDefault() {
  const [on, setOn] = useHideSender();
  return <HideSenderToggle checked={on} onChange={(v) => { setOn(v); setHideSenderDefault(v); }} />;
}

function Privacy() {
  return (
    <Section id="privacy" Icon={EyeOff} title="Privacy">
      <ul className="sb-check-list">
        <li><strong>Hidden by the shielded pool:</strong> who receives a payment and how much it is.</li>
        <li><strong>Public on Stellar:</strong> adding funds to the pool and taking them out, with the account and amount, and that a private payment was made, and when. With Hide my address on, a shared StealthBridge relay address appears as the sender instead of yours; with it off, your address does. With few people using the pool, timing and amounts can link payments.</li>
        <li><strong>Stored by StealthBridge:</strong> your wallet address, display name, saved recipients and business records. Never your keys or your private payments.</li>
      </ul>
      <div className="grid gap-2 border-t border-line pt-5">
        <HideSenderDefault />
        <p className="text-[14px] text-ink-2">Used for Send privately and Move to public. Adding funds always comes from your own address. The relay sees the transactions it submits and that they came from your session, never your keys, who you paid or how much.</p>
      </div>
      <div className="grid gap-2 border-t border-line pt-5">
        <strong>Private receiving with your Stellar address</strong>
        <p className="text-[15px] text-ink-2">Lets people pay you privately using just your Stellar address. It publishes, on Stellar, that your address can receive private payments, and your private receiving key. It doesn&apos;t reveal any payment. <Link href="/app/receive" className="sb-link">Turn it on in Receive</Link>.</p>
      </div>
    </Section>
  );
}

const FEATURE_TEXT: Record<string, string> = { testnet: "Open on Testnet", unavailable: "Unavailable", active: "On", disabled: "Off", configured: "Configured", "not-configured": "Not configured", "schema-missing": "Not set up", "database-unavailable": "Database unavailable" };

function NetworkStatus() {
  const [status, setStatus] = useState<{ state: "loading" } | { state: "error" } | { state: "ready"; data: FeatureStatus }>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    loadFeatureStatus(ctl.signal).then((data) => { if (!ctl.signal.aborted) setStatus({ state: "ready", data }); }).catch(() => { if (!ctl.signal.aborted) setStatus({ state: "error" }); });
    return () => ctl.abort();
  }, [revision]);
  const f = status.state === "ready" ? status.data.features : null;
  return (
    <Section id="network" Icon={Network} title="Network">
      <dl className="sb-details !mt-0">
        <dt>Network</dt><dd><Badge tone="pending">Stellar Testnet</Badge> <span className="text-ink-2">Test assets only. No real money.</span></dd>
        <dt>Service</dt>
        <dd>
          {status.state === "loading" ? <span className="sb-skeleton inline-block h-5 w-32" role="status" aria-label="Checking the service" /> : null}
          {status.state === "error" ? <span className="inline-flex flex-wrap items-center gap-2 text-ink-2">Didn&apos;t answer. <button type="button" className="sb-link !min-h-0" onClick={() => { setStatus({ state: "loading" }); setRevision((n) => n + 1); }}><RefreshCw size={13} aria-hidden /> Check again</button></span> : null}
          {f ? <span className="inline-flex flex-wrap gap-2"><Badge tone="private">Online</Badge><span className="text-ink-2">checked {new Date(status.state === "ready" ? status.data.observed_at_unix * 1000 : 0).toLocaleTimeString()}</span></span> : null}
        </dd>
        {f ? <>
          <dt>Private payments</dt><dd>{FEATURE_TEXT[f.private_payments] ?? f.private_payments}</dd>
          <dt>Saved recipients</dt><dd>{FEATURE_TEXT[f.account_beneficiaries] ?? f.account_beneficiaries}</dd>
          <dt>Fee sponsoring</dt><dd>{FEATURE_TEXT[f.relay] ?? f.relay}</dd>
        </> : null}
      </dl>
      <p className="text-[15px] text-ink-2" data-testid="history-source">
        {BOOTNODE_URL
          ? "Stellar keeps roughly the last 7 days of pool activity. Older activity comes from the StealthBridge history service, which stores only public pool events: it sees when this device connects, like any website, but never your keys, notes or balances."
          : "Syncing finds activity from roughly the last 7 days. This build has no history service, so a device that needs older activity can't catch up here."}
      </p>
      <p className="text-[15px]"><Link href="/status" className="sb-link">Full system status</Link></p>
    </Section>
  );
}

function Profile({ address }: { address: string }) {
  const [load, setLoad] = useState<{ state: "loading" } | { state: "error" } | { state: "ready"; saved: ProfileInput | null }>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState("");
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
      await saveCustomerProfile(address, { display_name: name, use_case: load.saved?.use_case ?? "personal", residence_country: load.saved?.residence_country ?? null });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Your name couldn't be saved."); }
    finally { setBusy(false); }
  }
  return (
    <Section id="profile" Icon={UserRound} title="Profile">
      {load.state === "loading" ? <span className="sb-skeleton block h-12" role="status" aria-label="Loading your profile" /> : null}
      {load.state === "error" ? <ErrorState title="Your profile couldn't be loaded." onRetry={() => { setLoad({ state: "loading" }); setRevision((n) => n + 1); }}>Nothing was changed.</ErrorState> : null}
      {load.state === "ready" ? (
        <form className="grid gap-3" onSubmit={(e) => void submit(e)}>
          <label className="sb-field">
            <span>Display name</span>
            <input className="sb-input" value={name} maxLength={80} autoComplete="nickname" onChange={(e) => { setName(e.target.value); setDone(false); }} />
            <span className="sb-field-hint">Shown to you and your business teammates. Not your legal name.</span>
          </label>
          <div className="sb-form-actions">
            <button type="submit" className="sb-btn sb-btn-primary" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</button>
            {done ? <span role="status" className="sb-saved"><Check size={15} aria-hidden /> Saved</span> : null}
          </div>
          {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
        </form>
      ) : null}
    </Section>
  );
}

type SessionRow = { session_id: string; label: string; created_at_unix: number; last_seen_unix: number; current: boolean };
type SessionList = { state: "loading" } | { state: "error" } | { state: "ready"; items: SessionRow[] };

function when(unix: number) {
  return new Date(unix * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Sessions() {
  const router = useRouter();
  const [list, setList] = useState<SessionList>({ state: "loading" });
  const [busy, setBusy] = useState<"" | "here" | "everywhere">("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/account/sessions", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(10_000)]) })
      .then(async (r) => {
        const data = (await r.json()) as { items?: SessionRow[] };
        if (!r.ok || !Array.isArray(data.items)) throw Error();
        setList({ state: "ready", items: data.items });
      })
      .catch(() => { if (!ctl.signal.aborted) setList({ state: "error" }); });
    return () => ctl.abort();
  }, [attempt]);
  async function everywhere() {
    setBusy("everywhere"); setError("");
    try {
      const r = await fetch("/api/account/sessions", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "revoke_all" }) });
      if (!r.ok) throw Error("Couldn't sign out everywhere. Nothing was changed. Try again.");
      forgetWallet();
      await disconnectStellarWallet();
      router.replace("/login");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't sign out everywhere."); setBusy(""); }
  }
  return (
    <Section id="sessions" Icon={LogOut} title="Sessions">
      <p className="text-[15px] text-ink-2">Each sign-in lasts up to two hours. Signing out everywhere ends every session, including this one.</p>
      {list.state === "loading" ? (
        <div className="grid gap-2" role="status" aria-label="Loading your sessions"><span className="sb-skeleton h-12" /><span className="sb-skeleton h-12" /></div>
      ) : list.state === "error" ? (
        <ErrorState title="We couldn't load your sessions." onRetry={() => { setList({ state: "loading" }); setAttempt((n) => n + 1); }}>You can still sign out on this device.</ErrorState>
      ) : (
        <ul className="sb-list" aria-label="Active sessions">
          {list.items.map((item) => (
            <li key={item.session_id} className="sb-row flex flex-wrap items-center justify-between gap-2">
              <span className="grid gap-0.5"><span className="font-medium">{item.label}</span><span className="text-[14px] text-ink-2">Signed in {when(item.created_at_unix)} · last active {when(item.last_seen_unix)}</span></span>
              {item.current ? <Badge tone="private">This device</Badge> : null}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="sb-btn sb-btn-secondary" disabled={!!busy} onClick={() => { setBusy("here"); setError(""); signOut(router).catch((e: unknown) => { setError(e instanceof Error ? e.message : "Couldn't sign out."); setBusy(""); }); }}>
          <LogOut size={16} aria-hidden /> Sign out on this device
        </button>
        <button type="button" className="sb-btn sb-btn-danger" disabled={!!busy || list.state === "error"} onClick={() => void everywhere()}>
          <LogOut size={16} aria-hidden /> {busy === "everywhere" ? "Signing out everywhere…" : "Sign out everywhere"}
        </button>
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Section>
  );
}

export function Settings({ address }: { address: string }) {
  return (
    <div className="sb-page sb-narrow !max-w-[860px]">
      <PageHeader title="Settings" description="Your wallet, private keys, privacy choices, network and sessions." />
      <nav aria-label="Settings sections" className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
        {[["account", "Account"], ["passkey", "Passkey"], ["keys", "Private keys"], ["privacy", "Privacy"], ["network", "Network"], ["profile", "Profile"], ["sessions", "Sessions"]].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="flex min-h-11 items-center text-ink-2 hover:text-ink">{label}</a>
        ))}
      </nav>
      <Account address={address} />
      <PasskeyAccount address={address} />
      <Keys />
      <Privacy />
      <NetworkStatus />
      <Profile address={address} />
      <Sessions />
    </div>
  );
}
