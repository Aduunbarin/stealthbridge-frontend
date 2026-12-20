"use client";
import { useState, type FormEvent } from "react";
import { Form } from "@/components/ui/form";
import { OpenRecoveryKey } from "@/components/passkey/recovery-key";
import { usePasskeySignIn } from "@/components/passkey/start";
import { reportClientError } from "@/lib/error-report";
import { accountErrorMessage, currentRecoveryKey, recoverAccount } from "@/lib/passkey-account";

/** Lost passkey with a separate recovery key: both files, a new passkey, and the same private keys. */
export function RecoverPasskey() {
  const signIn = usePasskeySignIn();
  const [opened, setOpened] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function recover(e: FormEvent) {
    e.preventDefault();
    setError("");
    const key = currentRecoveryKey();
    if (!key || !file) { setError("Choose your private key backup file."); return; }
    setBusy(true);
    try { await signIn(await recoverAccount(key, { file, passphrase }), false); }
    catch (err) {
      console.error("recovery failed", (err as { code?: string })?.code, (err as Error)?.message);
      if ((err as { code?: string })?.code) reportClientError(err);
      setError(accountErrorMessage(err, "replace"));
    } finally { setBusy(false); }
  }
  return (
    <div className="grid gap-4" data-testid="recover-passkey">
      {!opened ? <OpenRecoveryKey onOpen={() => setOpened(true)} /> : (
        <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void recover(e)} noValidate>
          <p className="sb-alert m-0" data-tone="success" role="status">Recovery key opened.</p>
          <div className="sb-field"><label htmlFor="recover-backup" className="sb-label">Private key backup file</label>
            <input id="recover-backup" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <div className="sb-field"><label htmlFor="recover-pass" className="sb-label">Backup passphrase</label>
            <input id="recover-pass" type="password" className="sb-input" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
            <p className="sb-field-hint">This is the backup of your private keys, not the recovery key file.</p></div>
          {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
          <div><button type="submit" className="sb-btn sb-btn-primary" disabled={busy} aria-busy={busy}>{busy ? "Replacing your passkey…" : "Create a new passkey and recover"}</button></div>
        </Form>
      )}
    </div>
  );
}
