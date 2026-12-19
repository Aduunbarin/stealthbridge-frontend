"use client";
import { Form } from "@/components/ui/form";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Check, Copy, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { amendPendingBusiness, validBusinessApplicationName, withdrawPendingBusiness } from "@/lib/business-onboarding";
import { useWorkspaces, type BusinessWorkspace } from "@/lib/workspaces";
import { BusinessGate, ROLE_LABEL } from "./gate";

function Rename({ business, address, onDone }: { business: BusinessWorkspace; address: string; onDone: (name: string) => void }) {
  const [name, setName] = useState(business.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = validBusinessApplicationName(name) && name !== business.name;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError("");
    try { await amendPendingBusiness(address, business.id, business.name, name); onDone(name); }
    catch (err) { setError(err instanceof Error ? err.message : "The name couldn't be saved."); }
    finally { setBusy(false); }
  }
  return (
    <Form className="grid gap-3" onSubmit={(e) => void submit(e)}>
      <label className="sb-field">
        <span>Business name</span>
        <input className="sb-input" value={name} maxLength={120} autoComplete="organization" onChange={(e) => { setName(e.target.value); setError(""); }} />
        <span className="sb-field-hint">Shown to your team and in invitations. Not checked against any company register.</span>
      </label>
      <div className="sb-form-actions">
        <button type="submit" className="sb-btn sb-btn-primary" disabled={!valid || busy}>{busy ? "Saving…" : "Save name"}</button>
      </div>
      {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
    </Form>
  );
}

function DeleteBusiness({ business, address }: { business: BusinessWorkspace; address: string }) {
  const router = useRouter();
  const { reload } = useWorkspaces();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (confirm !== business.name || busy) return;
    setBusy(true); setError("");
    try { await withdrawPendingBusiness(address, business.id, confirm); reload(); router.replace("/app"); }
    catch (err) { setError(err instanceof Error ? err.message.replace("This application has changed or contains protected history and cannot be withdrawn.", "Remove every other member first, then try again.") : "The business couldn't be deleted."); }
    finally { setBusy(false); }
  }
  return (
    <section className="sb-panel grid gap-4 border-[rgba(246,169,154,0.3)] md:!p-8" aria-labelledby="delete-title">
      <div className="flex items-start gap-3">
        <ShieldAlert size={20} className="mt-1 text-danger" aria-hidden />
        <div className="grid gap-1">
          <h2 id="delete-title" className="sb-section-title">Delete this business</h2>
          <p className="text-[15px] text-ink-2">Only possible while you are its only member. This can&apos;t be undone.</p>
        </div>
      </div>
      <Form className="grid gap-3" onSubmit={(e) => void submit(e)}>
        <label className="sb-field">
          <span>Type the business name to confirm</span>
          <input className="sb-input" value={confirm} placeholder={business.name} autoComplete="off" onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div><button type="submit" className="sb-btn sb-btn-danger" disabled={confirm !== business.name || busy}>{busy ? "Deleting…" : "Delete business"}</button></div>
        {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
      </Form>
    </section>
  );
}

export function BusinessProfile({ id }: { id: string }) {
  const { address, reload } = useWorkspaces();
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  return (
    <BusinessGate id={id}>
      {(b) => (
        <div className="sb-page sb-narrow">
          <PageHeader title="Business profile" />
          {notice ? <p className="sb-alert" data-tone="success" role="status"><Check size={16} aria-hidden /> {notice}</p> : null}
          <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="profile-title">
            <h2 id="profile-title" className="sb-section-title">{b.name}</h2>
            <dl className="sb-details !mt-0">
              <dt>Status</dt><dd><Badge tone={b.status === "active" ? "private" : "public"}>{b.status === "active" ? "Active on Testnet" : "Awaiting review"}</Badge></dd>
              <dt>Verification</dt><dd className="grid gap-1"><span><Badge tone="public">Unverified (Testnet)</Badge></span><span className="text-ink-2">StealthBridge doesn&apos;t check legal identity on Testnet.</span></dd>
              <dt>Your role</dt><dd>{ROLE_LABEL[b.role]}</dd>
              <dt>Reference</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <code className="sb-mono sb-break">{b.id}</code>
                <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => { void navigator.clipboard.writeText(b.id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setCopied(false)); }}>
                  {copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
                </button>
              </dd>
            </dl>
            {b.role === "owner" ? <Rename business={b} address={address} onDone={(name) => { setNotice(`Renamed to ${name}.`); reload(); }} /> :
              <p className="sb-subtle">Only owners can change the business name.</p>}
          </section>
          {b.role === "owner" ? <DeleteBusiness business={b} address={address} /> : null}
        </div>
      )}
    </BusinessGate>
  );
}
