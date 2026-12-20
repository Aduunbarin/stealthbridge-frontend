"use client";
import { Form } from "@/components/ui/form";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import type { PasskeyAccountRecord } from "@stealthbridge/sdk/passkey";
import { shortAddress } from "@/components/app-shell";
import { MakeRecoveryKey, OpenRecoveryKey } from "@/components/passkey/recovery-key";
import { AddressDisplay } from "@/components/ui/address-field";
import { Stepper } from "@/components/ui/stepper";
import {
  DAILY_LIMIT_TEXT, accountErrorMessage, createAccount, deployAccount, findAccount, heldRecoveryKey, isDeployed, keyBackup, restoreAccount, saveFile, setAccountMode,
  signedInWithPasskey,
} from "@/lib/passkey-account";
import { walletSigner } from "@/lib/stellar-wallets";
import { reportClientError } from "@/lib/error-report";
import { RELAY_NOTE } from "@/lib/relay-note";

const ACCOUNT_ADDRESS = /^C[A-Z2-7]{55}$/;

type Step = "loading" | "start" | "backup" | "deploy" | "done";
type Busy = "" | "create" | "restore" | "backup" | "deploy";

const STEPS = ["Passkey", "Backup", "Create account", "Done"] as const;
const stepIndex = (s: Step) => (s === "start" || s === "loading" ? 0 : s === "backup" ? 1 : s === "deploy" ? 2 : 3);

/**
 * Create a passkey account: the passkey on this device becomes the payment
 * key; the guardian (the signed-in Stellar wallet, or a separate recovery
 * key) approves the account's creation once and stays the recovery key. The wizard resumes from what this
 * browser already holds, so a closed tab never loses a created passkey.
 */
export function PasskeyOnboarding({ address }: { address: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("loading");
  const [record, setRecord] = useState<PasskeyAccountRecord | null>(null);
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState<{ text: string; unavailable: boolean } | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [saved, setSaved] = useState(false);
  /** Opening an existing account needs the backup file, and for some passkeys the account's address. */
  const [needs, setNeeds] = useState<null | "backup" | "address">(null);
  const [file, setFile] = useState<File | null>(null);
  const [account, setAccount] = useState("");
  /** Who may replace the passkey: the signed-in wallet, or a separate key (its address once the file is saved). */
  const [separate, setSeparate] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);
  /** The separate recovery key was opened from its file again (after a reload). */
  const [, setOpened] = useState(0);

  useEffect(() => {
    let live = true;
    findAccount(address).then((r) => {
      if (!live) return;
      if (!r) { setStep("start"); return; }
      setRecord(r);
      setStep(isDeployed(r.address) ? "done" : r.keySource === "passkey-device-seed" ? "backup" : "deploy");
    }, () => { if (live) setStep("start"); });
    return () => { live = false; };
  }, [address]);

  const fail = (e: unknown, context: "create" | "restore" = "create") => {
    console.error("passkey account step failed", (e as { code?: string })?.code, (e as Error)?.message);
    reportClientError(e);
    setError({ text: accountErrorMessage(e, context), unavailable: (e as { code?: string })?.code === "PASSKEY_UNAVAILABLE" });
  };

  async function create() {
    const guardian = separate ? recovery : address;
    if (!guardian) return;
    setBusy("create"); setError(null);
    try {
      // The name shows in the password manager and may sync: don't tie a separate key's account to the wallet.
      const made = await createAccount(guardian, separate ? "StealthBridge account" : `StealthBridge ${address.slice(0, 4)}…${address.slice(-4)}`, address);
      setRecord(made.record);
      setStep(made.backupRequired ? "backup" : "deploy");
    } catch (e) { fail(e); } finally { setBusy(""); }
  }

  async function restore(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    if (needs && !file) { setError({ text: "Choose your backup file.", unavailable: false }); return; }
    if (needs === "address" && !ACCOUNT_ADDRESS.test(account)) { setError({ text: "Enter the account's address (C…). It's under Details on the device where you created it.", unavailable: false }); return; }
    setBusy("restore");
    try {
      const r = await restoreAccount(address, needs && file ? { backup: { file, passphrase }, ...(needs === "address" ? { account } : {}) } : {});
      setRecord(r);
      setPassphrase(""); setFile(null);
      setAccountMode(address, "passkey");
      setStep("done");
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "ACCOUNT_NOT_FOUND") setNeeds("address");
      else if (code === "KEYS_MISSING") setNeeds((n) => n ?? "backup");
      fail(err, "restore");
    } finally { setBusy(""); }
  }

  async function backup(e: FormEvent) {
    e.preventDefault();
    if (!record) return;
    setError(null);
    if (passphrase.length < 12) { setError({ text: "Use a passphrase of at least 12 characters.", unavailable: false }); return; }
    setBusy("backup");
    try {
      saveFile(await keyBackup(record, passphrase), `stealthbridge-keys-${new Date().toISOString().slice(0, 10)}.json`);
      setSaved(true);
    } catch (err) { fail(err); } finally { setBusy(""); }
  }

  async function deploy() {
    if (!record) return;
    setBusy("deploy"); setError(null);
    try {
      await deployAccount(record, record.guardian === address ? walletSigner(address).signer : heldRecoveryKey(record.guardian)!);
      setAccountMode(address, "passkey");
      setStep("done");
    } catch (e) { fail(e); } finally { setBusy(""); }
  }

  const own = record?.guardian === address;
  if (step === "loading") return <div className="sb-panel" role="status" aria-label="Checking this device"><span className="sb-skeleton block h-24" /></div>;

  return (
    <section className="sb-panel grid gap-7 md:!p-8" aria-labelledby="passkey-step">
      <Stepper steps={STEPS} current={stepIndex(step)} />
      <div key={step} className="sb-step-in grid gap-6">
        {step === "start" ? (
          <>
            <h2 id="passkey-step" className="sb-h3">How this works</h2>
            <ul className="sb-check-list" data-testid="passkey-explainer">
              <li><strong>Your passkey is your payment key.</strong> It stays on this device (or in your password manager, if it syncs passkeys). It approves adding funds to your private balance. There&apos;s no seed phrase to write down.</li>
              <li><strong>A recovery key can replace the passkey.</strong> It approves the creation of the account once, now, and is the only way to replace the passkey if you lose it. You choose which key below, and it can&apos;t be changed later.</li>
              <li><strong>What the passkey can do.</strong> Only add funds to your private balance, up to {DAILY_LIMIT_TEXT}. Sending privately and withdrawing don&apos;t need the passkey. StealthBridge pays the network fee on Stellar Testnet.</li>
              <li><strong>Testnet only.</strong> Test assets, no real money.</li>
            </ul>
            <p className="m-0 text-[14px] text-ink-2">Adding funds from a passkey account is a public Stellar transaction, like adding from a wallet. {signedInWithPasskey(address) ? "" : "You still need to sign in with your wallet each time you open StealthBridge."}</p>
            {!needs ? (
              <fieldset className="m-0 grid gap-3 border-0 p-0" disabled={busy !== ""}>
                <legend className="sb-label mb-2">Recovery key</legend>
                <label className="flex items-start gap-3 text-[15px]">
                  <input type="radio" name="recovery" className="mt-1" checked={!separate} onChange={() => setSeparate(false)} />
                  <span><strong>Use my connected wallet</strong> (<span className="sb-mono">{shortAddress(address)}</span>). Nothing extra to keep, but anyone can see on Stellar that this wallet and the account belong together.</span>
                </label>
                <label className="flex items-start gap-3 text-[15px]">
                  <input type="radio" name="recovery" className="mt-1" checked={separate} onChange={() => setSeparate(true)} />
                  <span><strong>Use a separate recovery key.</strong> Nothing on Stellar links the account to your wallet through it, but you must keep its file and passphrase safe.</span>
                </label>
                {separate ? <MakeRecoveryKey onReady={setRecovery} onChange={() => setRecovery(null)} /> : null}
              </fieldset>
            ) : null}
            {error ? (
              <div className="grid gap-3">
                <p className="sb-alert m-0" data-tone="danger" role="alert">{error.text}</p>
                {error.unavailable ? <div><Link href="/app" className="sb-btn sb-btn-secondary">Use my Stellar wallet instead</Link></div> : null}
              </div>
            ) : null}
            {needs ? (
              <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void restore(e)} noValidate data-testid="restore-with-backup">
                <h3 className="sb-label m-0">Open your account with a backup file</h3>
                {needs === "address" ? (
                  <div className="sb-field"><label htmlFor="restore-account" className="sb-label">Account address</label>
                    <input id="restore-account" className="sb-input sb-mono" autoComplete="off" spellCheck={false} placeholder="C…" value={account} onChange={(e) => setAccount(e.target.value.trim())} /></div>
                ) : null}
                <div className="sb-field"><label htmlFor="restore-file" className="sb-label">Backup file</label>
                  <input id="restore-file" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
                <div className="sb-field"><label htmlFor="restore-pass" className="sb-label">Passphrase</label>
                  <input id="restore-pass" type="password" className="sb-input" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
                  <p className="sb-field-hint">The passphrase you chose when you made the backup. The file is opened on this device and never uploaded.</p></div>
                <div className="flex flex-wrap gap-3">
                  <button type="submit" className="sb-btn sb-btn-primary" disabled={busy !== ""} aria-busy={busy === "restore"}>{busy === "restore" ? "Opening…" : "Open my account"}</button>
                  <button type="button" className="sb-btn sb-btn-ghost" disabled={busy !== ""} onClick={() => { setNeeds(null); setError(null); setPassphrase(""); setFile(null); }}>Cancel</button>
                </div>
              </Form>
            ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="sb-btn sb-btn-primary" disabled={busy !== "" || (separate && !recovery)} aria-busy={busy === "create"} onClick={() => void create()}>
                {busy === "create" ? <><Loader2 size={16} className="animate-spin" aria-hidden /> Waiting for your passkey…</> : <><KeyRound size={16} aria-hidden /> Create a passkey</>}
              </button>
              <button type="button" className="sb-btn sb-btn-ghost" disabled={busy !== ""} aria-busy={busy === "restore"} onClick={() => void restore()}>
                {busy === "restore" ? "Waiting for your passkey…" : "I already have a passkey account"}
              </button>
            </div>
            )}
          </>
        ) : null}

        {step === "backup" && record ? (
          <>
            <h2 id="passkey-step" className="sb-h3">Save a backup of your private keys</h2>
            <p className="m-0 text-[15px] text-ink-2" data-testid="backup-why">
              {record.keySource === "passkey-device-seed"
                ? "This device or passkey can't recreate your private keys later, so they are kept on this device only. If you lose this device without a backup, your private balance is lost. Save the encrypted backup file now; we won't create the account until you have."
                : "Your private keys come from your passkey. A backup is extra insurance in case the passkey is lost."}
            </p>
            <Form className="grid gap-4" onSubmit={(e) => void backup(e)} noValidate>
              <div className="sb-field">
                <label htmlFor="passkey-backup-pass" className="sb-label">Passphrase for the backup file</label>
                <input id="passkey-backup-pass" type="password" className="sb-input" autoComplete="new-password" value={passphrase} onChange={(e) => { setPassphrase(e.target.value); setSaved(false); }} aria-describedby="passkey-backup-hint" />
                <p id="passkey-backup-hint" className="sb-field-hint">At least 12 characters. Without it the file can&apos;t be opened, by you or anyone else. Keep the file and the passphrase somewhere safe and separate.</p>
              </div>
              {error ? <p className="sb-field-error m-0" role="alert">{error.text}</p> : null}
              {saved ? <p className="sb-alert m-0" data-tone="success" role="status">Backup downloaded.</p> : null}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className="sb-btn sb-btn-secondary" disabled={busy !== ""}><Download size={16} aria-hidden /> {saved ? "Download again" : "Encrypt and download"}</button>
                <button type="button" className="sb-btn sb-btn-primary" disabled={!saved || busy !== ""} onClick={() => { setError(null); setStep("deploy"); }}>Continue</button>
              </div>
            </Form>
          </>
        ) : null}

        {step === "deploy" && record ? (
          <>
            <h2 id="passkey-step" className="sb-h3">Create the account on Stellar</h2>
            <p className="m-0 text-[15px] text-ink-2">{own ? <>Your Stellar wallet (<span className="sb-mono">{shortAddress(address)}</span>)</> : "Your recovery key"} approves the account once. StealthBridge pays the network fee on Testnet. This is a public Stellar transaction; it creates an empty account and moves no funds.</p>
            <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p>
            {busy === "deploy" ? <p className="m-0 flex items-center gap-2 text-[15px]" role="status" aria-live="polite" data-testid="deploy-progress"><Loader2 size={16} className="animate-spin text-mint" aria-hidden /> {own ? "Approve in your wallet, then wait" : "Wait"} while Stellar confirms. This can take up to a minute.</p> : null}
            {error ? <p className="sb-field-error m-0" role="alert">{error.text}</p> : null}
            {own || heldRecoveryKey(record.guardian) ? (
              <div>
                <button type="button" className="sb-btn sb-btn-primary" disabled={busy !== ""} aria-busy={busy === "deploy"} onClick={() => void deploy()}>
                  <ShieldCheck size={16} aria-hidden /> {own ? "Approve in your wallet and create the account" : "Create the account"}
                </button>
              </div>
            ) : (
              <div className="grid gap-3">
                <p className="m-0 text-[15px] text-ink-2">The recovery key isn&apos;t kept on this device, so open its file to approve.</p>
                <OpenRecoveryKey expected={record.guardian} onOpen={() => setOpened((n) => n + 1)} />
              </div>
            )}
          </>
        ) : null}

        {step === "done" && record ? (
          <>
            <h2 id="passkey-step" className="sb-h3 flex items-center gap-2"><CheckCircle2 size={20} className="text-mint" aria-hidden /> Your passkey account is ready</h2>
            <p className="sb-alert m-0" data-tone="success" role="status">Created on Stellar Testnet. You pay with your passkey from now on.</p>
            <ul className="sb-check-list">
              <li>The passkey can only add funds to your private balance, up to {DAILY_LIMIT_TEXT}.</li>
              <li>{record.keySource === "passkey-prf" ? "Your private keys come from your passkey, so the same passkey opens them on another device. A backup file in Settings is still a good idea." : "Your private keys are kept on this device, so keep your backup file safe."}</li>
              <li>To add funds, first send test EURC or USDC to the account. Its address is under Details on the Balance page.{own ? "" : " Sending them from your everyday wallet links the two on Stellar."}</li>
            </ul>
            <details className="text-[15px]">
              <summary className="cursor-pointer text-ink-2">Details</summary>
              <div className="mt-3"><AddressDisplay address={record.address} label="Your passkey account address" /></div>
            </details>
            <div>
              <button type="button" className="sb-btn sb-btn-primary" onClick={() => { setAccountMode(address, "passkey"); router.push("/app"); }}>Go to your balance</button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
