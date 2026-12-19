"use client";
import { Form } from "@/components/ui/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Building2, Clock3, Plus, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";
import { registerBusinessOnboarding, validBusinessApplicationName } from "@/lib/business-onboarding";
import { loadTeamInvitations, submitTeamInviteAction, type TeamInviteRecord } from "@/lib/team-invites";
import { useWorkspaces } from "@/lib/workspaces";
import { formatDate, ROLE_LABEL } from "./gate";

/** Invitations addressed to this wallet: accepting joins the business as a viewer. */
function InvitationsForYou() {
  const { address, reload } = useWorkspaces();
  const [load, setLoad] = useState<{ state: "loading" } | { state: "error" } | { state: "ready"; items: TeamInviteRecord[] }>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    loadTeamInvitations(address, ctl.signal)
      .then((d) => { if (!ctl.signal.aborted) setLoad({ state: "ready", items: d.received }); })
      .catch(() => { if (!ctl.signal.aborted) setLoad({ state: "error" }); });
    return () => ctl.abort();
  }, [address, revision]);
  async function accept(row: TeamInviteRecord) {
    setBusy(true); setMessage("");
    try { await submitTeamInviteAction({ action: "accept", invitation_id: row.id }); setMessage(`You joined ${row.organization_name} as a viewer.`); reload(); setLoad({ state: "loading" }); setRevision((n) => n + 1); }
    catch (e) { setMessage(e instanceof Error ? e.message : "The invitation couldn't be accepted."); }
    finally { setBusy(false); }
  }
  return (
    <section className="sb-panel grid gap-4 md:!p-8" aria-labelledby="for-you-title" id="invitations">
      <h2 id="for-you-title" className="sb-section-title">Invitations for you</h2>
      {load.state === "loading" ? <span className="sb-skeleton block h-10" role="status" aria-label="Loading invitations" /> : null}
      {load.state === "error" ? <ErrorState title="Invitations couldn't be loaded." onRetry={() => { setLoad({ state: "loading" }); setRevision((n) => n + 1); }} /> : null}
      {load.state === "ready" && load.items.length === 0 ? <p className="sb-subtle">No invitations for this wallet. Someone with an invitation link? Open it and sign in.</p> : null}
      {load.state === "ready" && load.items.length > 0 ? (
        <ul className="sb-list rounded-[12px] border border-line">
          {load.items.map((row) => (
            <li key={row.id} className="sb-row flex-wrap">
              <span className="sb-row-main"><strong>{row.organization_name}</strong><span><Clock3 size={12} className="inline" aria-hidden /> Expires {formatDate(row.expires_at_unix)} · joins as viewer</span></span>
              <button type="button" className="sb-btn sb-btn-primary sb-btn-sm" disabled={busy} onClick={() => void accept(row)}>Accept</button>
            </li>
          ))}
        </ul>
      ) : null}
      {message ? <p className="sb-alert" role="status">{message}</p> : null}
    </section>
  );
}

export function CreateBusiness() {
  const router = useRouter();
  const { address, reload } = useWorkspaces();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (busy || !validBusinessApplicationName(trimmed)) return;
    setBusy(true); setError("");
    try {
      const r = await registerBusinessOnboarding(address, trimmed);
      reload();
      router.push(`/app/business/${r.applications[0].id}`);
    } catch (err) { setError((err instanceof Error ? err.message : "The business couldn't be created.")); setBusy(false); }
  }
  return (
    <div className="sb-page sb-narrow">
      <PageHeader title="Create a business" description="A workspace for your team: roles, invitations, API keys and webhooks. Private payouts come next." />
      <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="create-title">
        <h2 id="create-title" className="sb-sr-only">Business details</h2>
        <Form className="grid gap-4" onSubmit={(e) => void submit(e)}>
          <label className="sb-field">
            <span>Business name</span>
            <input className="sb-input" value={name} maxLength={120} autoComplete="organization" required onChange={(e) => { setName(e.target.value); setError(""); }} />
            <span className="sb-field-hint">You become its owner. StealthBridge doesn&apos;t verify legal identity on Testnet.</span>
          </label>
          <div><button type="submit" className="sb-btn sb-btn-primary" disabled={busy || !validBusinessApplicationName(name.trim())}><Plus size={16} aria-hidden /> {busy ? "Creating…" : "Create business"}</button></div>
          {error ? <p className="sb-field-error" role="alert">{error}</p> : null}
        </Form>
      </section>
      <InvitationsForYou />
    </div>
  );
}

export function BusinessList() {
  const { list, reload } = useWorkspaces();
  return (
    <div className="sb-page">
      <PageHeader title="Your businesses" actions={<Link href="/app/business/new" className="sb-btn sb-btn-primary sb-btn-sm"><Plus size={15} aria-hidden /> Create a business</Link>} />
      {list.state === "loading" ? <LoadingPanel label="Loading your businesses" /> : null}
      {list.state === "error" ? <ErrorState title="We couldn't load your businesses." onRetry={reload}>Nothing was changed.</ErrorState> : null}
      {list.state === "ready" && list.partial ? <p className="sb-alert" data-tone="warning" role="note">Some business records didn&apos;t load. The list may be incomplete; try again shortly.</p> : null}
      {list.state === "ready" && list.businesses.length === 0 ? (
        <section className="sb-panel"><EmptyState icon={<UsersRound size={20} aria-hidden />} title="No businesses yet"
          action={<Link href="/app/business/new" className="sb-btn sb-btn-primary">Create a business</Link>}>Create one, or accept an invitation from a teammate.</EmptyState></section>
      ) : null}
      {list.state === "ready" && list.businesses.length > 0 ? (
        <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
          {list.businesses.map((b) => (
            <li key={b.id}>
              <Link href={`/app/business/${b.id}`} className="sb-panel flex items-center gap-4 !p-5 transition-colors hover:border-line-strong">
                <span className="sb-org-icon"><Building2 size={18} aria-hidden /></span>
                <span className="grid flex-1 gap-0.5"><strong>{b.name}</strong><span className="text-[14px] text-ink-2">{ROLE_LABEL[b.role]}</span></span>
                {b.status === "pending" ? <Badge tone="public">Awaiting review</Badge> : null}
                <ArrowRight size={16} className="text-ink-2" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
