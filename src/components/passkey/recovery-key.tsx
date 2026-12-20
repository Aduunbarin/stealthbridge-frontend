"use client";
import { useState, type FormEvent } from "react";
import { Download, KeyRound } from "lucide-react";
import { Form } from "@/components/ui/form";
import { accountErrorMessage, newRecoveryKey, openRecoveryKey, saveFile } from "@/lib/passkey-account";

const today = () => new Date().toISOString().slice(0, 10);

/** Makes a separate recovery key and won't go on until its encrypted file was downloaded. */
export function MakeRecoveryKey({ onReady, onChange }: { onReady: (address: string) => void; onChange?: () => void }) {
  const [passphrase, setPassphrase] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function make(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (passphrase.length < 12) { setError("Use a passphrase of at least 12 characters."); return; }
    setBusy(true);
    try {
      const { address, file } = await newRecoveryKey(passphrase);
      saveFile(file, `stealthbridge-recovery-key-${today()}.json`);
      setSaved(true);
      onReady(address);
    } catch (err) { setError(accountErrorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void make(e)} noValidate data-testid="make-recovery-key">
      <div className="sb-field"><label htmlFor="recovery-pass" className="sb-label">Passphrase for the recovery key file</label>
        <input id="recovery-pass" type="password" className="sb-input" autoComplete="new-password" value={passphrase} onChange={(e) => { setPassphrase(e.target.value); if (saved) { setSaved(false); onChange?.(); } }} />
        <p className="sb-field-hint">At least 12 characters. The key is made on this device and never sent to us. Only this file and passphrase can replace a lost passkey, and nobody can reset them.</p></div>
      {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
      {saved ? <p className="sb-alert m-0" data-tone="success" role="status">Recovery key downloaded. Keep the file and the passphrase somewhere safe, not only on this device.</p> : null}
      {!saved ? <div><button type="submit" className="sb-btn sb-btn-secondary" disabled={busy} aria-busy={busy}><Download size={16} aria-hidden /> {busy ? "Encrypting…" : "Make and download the recovery key"}</button></div> : null}
    </Form>
  );
}

/** Opens a recovery key from its file, for this page only. */
export function OpenRecoveryKey({ expected, onOpen }: { expected?: string; onOpen: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!file) { setError("Choose your recovery key file."); return; }
    setBusy(true);
    try { await openRecoveryKey(file, passphrase, expected); setPassphrase(""); onOpen(); }
    catch (err) { setError(accountErrorMessage(err, "replace")); } finally { setBusy(false); }
  }
  return (
    <Form className="grid gap-4 rounded-xl border border-line p-4" onSubmit={(e) => void open(e)} noValidate data-testid="open-recovery-key">
      <div className="sb-field"><label htmlFor="recovery-file" className="sb-label">Recovery key file</label>
        <input id="recovery-file" type="file" accept="application/json,.json" className="sb-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <div className="sb-field"><label htmlFor="recovery-file-pass" className="sb-label">Recovery key passphrase</label>
        <input id="recovery-file-pass" type="password" className="sb-input" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        <p className="sb-field-hint">The file is opened on this device and never uploaded.</p></div>
      {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
      <div><button type="submit" className="sb-btn sb-btn-secondary" disabled={busy} aria-busy={busy}><KeyRound size={16} aria-hidden /> {busy ? "Opening…" : "Open the recovery key"}</button></div>
    </Form>
  );
}
