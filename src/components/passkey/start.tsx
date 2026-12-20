"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import type { PasskeyAccountRecord } from "@stealthbridge/sdk/passkey";
import { Form } from "@/components/ui/form";
import { MakeRecoveryKey } from "@/components/passkey/recovery-key";
import { reportClientError } from "@/lib/error-report";
import { accountErrorMessage, createAccount, isDeployed, passkeySignInAccount, passkeySignInKeyOf, rememberPasskeySignIn, restoreAccount } from "@/lib/passkey-account";
import { signInAs } from "@/lib/sign-in";

/** Signs in with the account's own sign-in key, then opens the app or the rest of the setup. */
export function usePasskeySignIn() {
  const router = useRouter();
  return async (record: PasskeyAccountRecord, prompt: boolean) => {
    const id = await passkeySignInKeyOf(record, prompt);
    await signInAs(id.address, async (c) => ({ signature: await id.signMessage(c.message) }));
    rememberPasskeySignIn(id.address, record.address);
    router.replace(isDeployed(record.address) ? "/app" : "/app/passkey/new");
    router.refresh();
  };
}

/** Use StealthBridge with a passkey and no wallet: sign in to an account, or make one with a separate recovery key. */
export function PasskeyStart() {
  const signIn = usePasskeySignIn();
  const [creating, setCreating] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "open" | "create">("");
  const [error, setError] = useState("");
  const [needsBackup, setNeedsBackup] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [here, setHere] = useState<PasskeyAccountRecord | null>(null);
  useEffect(() => { let live = true; passkeySignInAccount().then((r) => { if (live) setHere(r); }, () => {}); return () => { live = false; }; }, []);

  function fail(e: unknown, context: "create" | "restore") {
    console.error("passkey sign-in failed", (e as { code?: string })?.code, (e as Error)?.message);
    const code = (e as { code?: string })?.code;
    if (code) reportClientError(e);
    if (code === "KEYS_MISSING") setNeedsBackup(true);
    setError(code ? accountErrorMessage(e, context) : e instanceof Error ? e.message : "Something went wrong. Try again.");
  }
  async function open(e?: FormEvent) {
    e?.preventDefault();
    setError("");
    if (needsBackup && !file) { setError("Choose your backup file."); return; }
    setBusy("open");
    try {
      if (here && !needsBackup) await signIn(here, true);
      else await signIn(await restoreAccount(null, needsBackup && file ? { backup: { file, passphrase } } : {}), false);
    } catch (err) { fail(err, "restore"); } finally { setBusy(""); }
  }
  async function create() {
    if (!recovery) return;
    setBusy("create"); setError("");
    // A passkey made before the sign-in failed is kept: sign in with it instead of making another.
    try { const record = here ?? (await createAccount(recovery, "StealthBridge account")).record; setHere(record); await signIn(record, false); }
    catch (err) { fail(err, "create"); } finally { setBusy(""); }
  }

  return (
    <div className="grid gap-6">
      {!creating ? (
        <>
          {needsBackup ? (
            <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void open(e)} noValidate data-testid="start-with-backup">
              <div className="sb-field"><label htmlFor="start-file" className="sb-label">Private key backup file</label>
                <input id="start-file" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
              <div className="sb-field"><label htmlFor="start-pass" className="sb-label">Passphrase</label>
                <input id="start-pass" type="password" className="sb-input" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
                <p className="sb-field-hint">The file is opened on this device and never uploaded.</p></div>
              <div><button type="submit" className="sb-btn sb-btn-primary" disabled={busy !== ""} aria-busy={busy === "open"}>{busy === "open" ? "Opening…" : "Open my account"}</button></div>
            </Form>
          ) : (
            <button type="button" className="sb-btn sb-btn-primary sb-btn-lg sb-btn-block" disabled={busy !== ""} aria-busy={busy === "open"} onClick={() => void open()}>
              {busy === "open" ? <><Loader2 size={17} className="sb-spin" aria-hidden /> Waiting for your passkey…</> : <><KeyRound size={17} aria-hidden /> Sign in with my passkey</>}
            </button>
          )}
          <div className="grid gap-2 border-t border-line pt-5">
            <button type="button" className="sb-btn sb-btn-secondary sb-btn-lg sb-btn-block" disabled={busy !== ""} onClick={() => { setCreating(true); setError(""); }}>Create a new account</button>
            <p className="m-0 text-[15px] text-ink-2">Made your account with a wallet? <Link className="font-semibold text-mint underline-offset-4 hover:underline" href="/login">Sign in with that wallet</Link>.</p>
            <p className="m-0 text-[15px] text-ink-2">Lost your passkey? <Link className="font-semibold text-mint underline-offset-4 hover:underline" href="/recovery">Recover your account</Link>.</p>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3">
            <h2 className="sb-h3">1. Save your recovery key</h2>
            <p className="m-0 text-[15px] text-ink-2">If you lose your passkey, this key is the only way to replace it. It can&apos;t see your private payments.</p>
            <MakeRecoveryKey onReady={setRecovery} onChange={() => setRecovery(null)} />
          </div>
          <div className="grid gap-3">
            <h2 className="sb-h3">2. Create your passkey</h2>
            <p className="m-0 text-[15px] text-ink-2">It approves adding funds and signs you in. Your device asks for your fingerprint, face or PIN.</p>
            <button type="button" className="sb-btn sb-btn-primary sb-btn-lg sb-btn-block" disabled={!recovery || busy !== ""} aria-busy={busy === "create"} onClick={() => void create()}>
              {busy === "create" ? <><Loader2 size={17} className="sb-spin" aria-hidden /> Waiting for your passkey…</> : <><KeyRound size={17} aria-hidden /> Create a passkey</>}
            </button>
          </div>
        </>
      )}
      {error ? <p className="sb-alert m-0" data-tone="danger" role="alert">{error}</p> : null}
    </div>
  );
}
