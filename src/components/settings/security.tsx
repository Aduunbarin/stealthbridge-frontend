"use client";
import { Form } from "@/components/ui/form";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Download, Fingerprint, Trash2, Upload, Wallet } from "lucide-react";
import { AddressDisplay } from "@/components/ui/address-field";
import { UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { Section } from "@/components/settings/section";
import { DAILY_LIMIT_TEXT, accountErrorMessage, findAccount, keyBackup, replacePasskey, saveFile, setAccountMode } from "@/lib/passkey-account";
import { privateErrorMessage } from "@/lib/private-payments";
import { reportClientError } from "@/lib/error-report";
import { walletSigner } from "@/lib/stellar-wallets";
import { recallWallet } from "@/lib/wallet-memory";
import type { PasskeyAccountRecord } from "@stealthbridge/sdk/passkey";

/** Where this account's private keys come from, in one line. */
function KeySource() {
  const { mode, address } = usePrivatePayments();
  const [wallet, setWallet] = useState<ReturnType<typeof recallWallet> | undefined>(undefined);
  useEffect(() => { const t = setTimeout(() => setWallet(recallWallet(address)), 0); return () => clearTimeout(t); }, [address]);
  if (mode === "passkey") return <p className="m-0 text-[15px] text-ink-2">They come from your passkey, or are kept on this device.</p>;
  if (wallet === undefined) return null;
  if (wallet === null) return <p className="m-0 text-[15px] text-ink-2">Sign in again so we can check what your wallet supports.</p>;
  return <p className="m-0 text-[15px] text-ink-2">{wallet.signsMessages
    ? "Your wallet creates them by signing a message. The same wallet account gives the same keys on any device."
    : "Your wallet can't sign messages, so they are kept on this device. Keep a backup."}</p>;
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
    <Section id="keys" title="Private keys">
      <p className="sb-body">Your private keys let you see and spend what you hold privately. They stay on this device; StealthBridge never has them.</p>
      <KeySource />
      {!ready ? <UnlockPrivate compact /> : (
        <>
          <dl className="sb-details !mt-0"><dt>Last backed up</dt><dd className="text-ink-2">{lastBackup === undefined ? "Checking…" : lastBackup ? new Date(lastBackup).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Never"}</dd></dl>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => { setMessage(null); setMode("backup"); }}><Download size={16} aria-hidden /> Download backup</button>
            <button type="button" className="sb-btn sb-btn-secondary" disabled={busy} onClick={() => { setMessage(null); setMode("restore"); }}><Upload size={16} aria-hidden /> Restore from backup</button>
            <button type="button" className="sb-btn sb-btn-danger sb-btn-wrap" disabled={busy} onClick={() => { setMessage(null); setMode("forget"); }}><Trash2 size={16} aria-hidden /> Remove private keys from this device</button>
          </div>
          {mode === "backup" || mode === "restore" ? (
            <Form className="grid gap-4" onSubmit={(e) => void act(e)}>
              {mode === "restore" ? (
                <div className="sb-field"><label htmlFor="backup-file" className="sb-label">Backup file</label>
                  <input id="backup-file" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
              ) : null}
              <div className="sb-field"><label htmlFor="backup-pass" className="sb-label">Passphrase</label>
                <input id="backup-pass" type="password" className="sb-input" autoComplete={mode === "backup" ? "new-password" : "current-password"} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
                <p className="sb-field-hint">{mode === "backup" ? "At least 12 characters. Without it the file can't be opened, by you or anyone else." : "The passphrase you chose when you made the backup."}</p></div>
              <div className="flex gap-3"><button type="submit" className="sb-btn sb-btn-primary" disabled={busy}>{mode === "backup" ? "Encrypt and download" : "Restore"}</button>
                <button type="button" className="sb-btn sb-btn-ghost" onClick={() => setMode("idle")}>Cancel</button></div>
            </Form>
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
      setRecord(await replacePasskey(record, walletSigner(address).signer));
      setReplacing(false); setSaved(false); setPassphrase("");
      setMessage({ tone: "success", text: "Your passkey was replaced on Stellar. The new passkey now approves adding funds; the old one no longer works. On another device, open the account with the new passkey and your backup file." });
    } catch (err) {
      console.error("replace passkey failed", (err as { code?: string })?.code, (err as Error)?.message);
      reportClientError(err);
      setMessage({ tone: "danger", text: accountErrorMessage(err, "replace") });
    } finally { setBusy(""); }
  }
  return (
    <Section id="passkey" title="Passkey account">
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
            <dt>Recovery key</dt><dd className="text-ink-2">The wallet you signed in with. It can only replace the passkey. A separate recovery key isn&apos;t available yet.</dd>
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
            <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void backup(e)} noValidate data-testid="replace-passkey">
              <p className="m-0 text-[15px] text-ink-2">Use this if the passkey is lost or compromised. You create a new passkey here and your recovery wallet approves the change once. The old passkey stops working. Your private keys stay the same, but the new passkey can&apos;t recreate them, so save a backup first.</p>
              <div className="sb-field"><label htmlFor="replace-pass" className="sb-label">Passphrase for the backup file</label>
                <input id="replace-pass" type="password" className="sb-input" autoComplete="new-password" value={passphrase} onChange={(e) => { setPassphrase(e.target.value); setSaved(false); }} />
                <p className="sb-field-hint">At least 12 characters. Without it the file can&apos;t be opened.</p></div>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className="sb-btn sb-btn-secondary" disabled={busy !== ""}><Download size={16} aria-hidden /> {saved ? "Download again" : "Encrypt and download"}</button>
                <button type="button" className="sb-btn sb-btn-primary" disabled={!saved || busy !== ""} aria-busy={busy === "replace"} onClick={() => void replace()}>{busy === "replace" ? "Approve in your wallet…" : "Create a new passkey and replace"}</button>
                <button type="button" className="sb-btn sb-btn-ghost" disabled={busy === "replace"} onClick={() => setReplacing(false)}>Cancel</button>
              </div>
            </Form>
          ) : null}
        </>
      )}
      {message ? <p className="sb-alert m-0" data-tone={message.tone} role={message.tone === "danger" ? "alert" : "status"}>{message.text}</p> : null}
    </Section>
  );
}

/** One place for everything that protects access: private keys, backup, and the passkey account. */
export function Security({ address }: { address: string }) {
  return (
    <>
      <Keys />
      <PasskeyAccount address={address} />
    </>
  );
}
