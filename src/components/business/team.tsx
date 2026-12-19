"use client";
import { Form } from "@/components/ui/form";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Link2, RefreshCw, Trash2, UserPlus, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";
import type { OrganizationRole } from "@/lib/account-directory";
import { ASSIGNABLE_ROLES, changeTeam, loadOrganizationTeam, mayChange, OrganizationTeamReadError, type OrganizationTeam } from "@/lib/organization-team";
import { canonicalStellarAccountAddress } from "@/lib/stellar-address";
import { loadTeamInvitations, submitTeamInviteAction, type CreatedLink, type TeamInvitationDirectory } from "@/lib/team-invites";
import { useWorkspaces, type BusinessWorkspace } from "@/lib/workspaces";
import { BusinessGate, formatDate, ROLE_HELP, ROLE_LABEL } from "./gate";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;
type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };

function Members({ business, address, team, onChanged }: { business: BusinessWorkspace; address: string; team: OrganizationTeam; onChanged: (msg: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState("");
  const actor = team.organization.your_role as OrganizationRole;

  async function apply(member: string, role?: OrganizationRole) {
    setBusy(member); setError("");
    try {
      const r = await changeTeam(business.id, role ? { action: "change_role", account_address: member, role } : { action: "remove", account_address: member });
      onChanged(r.action === "removed" ? `${short(member)} was removed from the team.` : `${short(member)} is now ${ROLE_LABEL[r.role!].toLowerCase()}.`);
      setConfirm(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The change couldn't be saved.");
    } finally { setBusy(null); }
  }

  return (
    <section className="sb-panel sb-card-flush" aria-labelledby="members-title">
      <div className="sb-card-head">
        <h2 id="members-title" className="sb-section-title">Members</h2>
        <span className="sb-subtle">{team.members.length}{team.next_cursor ? "+" : ""} on this page</span>
      </div>
      {error ? <p className="sb-alert m-4" data-tone="danger" role="alert">{error}</p> : null}
      <ul className="sb-list" aria-label="Team members">
        {team.members.map((m) => {
          const self = m.account_address === address;
          const editable = !self && mayChange(actor, m.role);
          return (
            <li key={m.account_address} className="sb-row flex-wrap" aria-label={self ? "You" : short(m.account_address)}>
              <span className="sb-avatar" aria-hidden>{m.account_address.slice(1, 3)}</span>
              <span className="sb-row-main">
                <strong>{self ? "You" : <span className="sb-mono">{short(m.account_address)}</span>}</strong>
                <span>Joined {formatDate(m.joined_at_unix)} · {ROLE_HELP[m.role]}</span>
              </span>
              <span className="sb-row-end sb-row-actions">
                {editable ? (
                  <label className="sr-only-label">
                    <span className="sb-sr-only">Role for {self ? "you" : short(m.account_address)}</span>
                    <select className="sb-input !min-h-10 !w-auto !py-0 !text-[14px]" value={m.role} disabled={busy !== null}
                      onChange={(e) => void apply(m.account_address, e.target.value as OrganizationRole)}>
                      {ASSIGNABLE_ROLES.filter((r) => r === m.role || mayChange(actor, m.role, r)).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </label>
                ) : <Badge>{ROLE_LABEL[m.role]}</Badge>}
                {editable ? (confirm === m.account_address ? (
                  <>
                    <button type="button" className="sb-btn sb-btn-danger sb-btn-sm" disabled={busy !== null} onClick={() => void apply(m.account_address)}>Remove</button>
                    <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => setConfirm(null)}>Keep</button>
                  </>
                ) : (
                  <button type="button" className="sb-icon-btn" aria-label={`Remove ${short(m.account_address)}`} onClick={() => setConfirm(m.account_address)}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                )) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="sb-card-foot sb-subtle">Nobody can change their own role. Owners manage everyone; admins manage operators, approvers and viewers.</p>
    </section>
  );
}

function Invitations({ business, address, onChanged }: { business: BusinessWorkspace; address: string; onChanged: (msg: string) => void }) {
  const [load, setLoad] = useState<Load<TeamInvitationDirectory>>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState<CreatedLink | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    loadTeamInvitations(address, ctl.signal, business.id)
      .then((data) => { if (!ctl.signal.aborted) setLoad({ state: "ready", data }); })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setLoad({ state: "error", message: e instanceof Error ? e.message : "Invitations are unavailable." }); });
    return () => ctl.abort();
  }, [address, business.id, revision]);
  const refresh = () => { setLoad({ state: "loading" }); setRevision((n) => n + 1); };
  const invitee = canonicalStellarAccountAddress(to);
  const toError = to && !invitee ? "That isn't a Stellar account address (G…)." : invitee === address ? "That's your own address." : "";

  async function run(action: Parameters<typeof submitTeamInviteAction>[0], done: string) {
    setBusy(true); setError("");
    try {
      const result = await submitTeamInviteAction(action);
      if (action.action === "create_link") setLink(result as CreatedLink);
      if (action.action === "create") setTo("");
      onChanged(done);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "The invitation action failed."); }
    finally { setBusy(false); }
  }
  const linkUrl = link ? `${typeof window === "undefined" ? "" : location.origin}/join#${link.token_once}` : "";
  async function copy() {
    try { await navigator.clipboard.writeText(linkUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }

  const sent = load.state === "ready" ? load.data.sent : [];
  const links = load.state === "ready" ? load.data.links ?? [] : [];
  const linksAvailable = load.state === "ready" && load.data.links_available === true;

  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="invite-title">
      <div className="grid gap-1">
        <h2 id="invite-title" className="sb-section-title">Invite teammates</h2>
        <p className="text-[15px] text-ink-2">Everyone joins as a viewer. Give them their real role here once they&apos;ve joined. Invitations expire after seven days.</p>
      </div>
      <Form className="grid gap-3 md:grid-cols-[1fr_auto] md:items-start" onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (invitee && invitee !== address) void run({ action: "create", organization_id: business.id, invited_account: invitee, role: "viewer" }, "Invitation sent. They'll see it after signing in with that Stellar account.");
      }}>
        <label className="sb-field">
          <span>Their Stellar address</span>
          <input className="sb-input sb-mono" value={to} onChange={(e) => setTo(e.target.value.trim().toUpperCase())} maxLength={56} placeholder="G…"
            autoComplete="off" spellCheck={false} aria-invalid={!!toError || undefined} aria-describedby="invite-hint" />
          <span id="invite-hint" className={toError ? "sb-field-error" : "sb-field-hint"}>{toError || "They accept it after signing in with this account."}</span>
        </label>
        <button type="submit" className="sb-btn sb-btn-primary md:mt-[30px]" disabled={busy || !invitee || invitee === address}><UserPlus size={15} aria-hidden /> Invite by address</button>
      </Form>

      <div className="grid gap-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-0.5">
            <strong>Invitation link</strong>
            <span className="text-[14px] text-ink-2">A single-use link: whoever opens it and signs in joins as a viewer. Share it privately.</span>
          </div>
          <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" disabled={busy || load.state !== "ready" || !linksAvailable}
            onClick={() => void run({ action: "create_link", organization_id: business.id }, "Invitation link created. Copy it now: it's shown only once.")}>
            <Link2 size={15} aria-hidden /> Create a link
          </button>
        </div>
        {load.state === "ready" && !linksAvailable ? <p className="sb-subtle">Invitation links aren&apos;t switched on for this deployment yet.</p> : null}
        {link ? (
          <div className="sb-alert" data-tone="success" role="status">
            <div className="grid flex-1 gap-2">
              <strong>Copy this link now. It won&apos;t be shown again.</strong>
              <code className="sb-mono sb-break">{linkUrl}</code>
              <span className="text-[14px] text-ink-2">Expires {formatDate(link.expires_at_unix)}.</span>
            </div>
            <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => void copy()}>{copied ? <><Check size={15} aria-hidden /> Copied</> : <><Copy size={15} aria-hidden /> Copy link</>}</button>
          </div>
        ) : null}
      </div>

      {error ? <p className="sb-alert" data-tone="danger" role="alert">{error}</p> : null}

      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[16px] font-semibold">Open invitations</h3>
          <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={refresh} disabled={load.state === "loading"}><RefreshCw size={14} aria-hidden /> Refresh</button>
        </div>
        {load.state === "loading" ? <div role="status" aria-label="Loading invitations"><span className="sb-skeleton block h-10" /></div> : null}
        {load.state === "error" ? <ErrorState title="Invitations couldn't be loaded." onRetry={refresh}>{load.message} Nothing was changed.</ErrorState> : null}
        {load.state === "ready" && sent.length === 0 && links.length === 0 ? <p className="sb-subtle">No invitations yet.</p> : null}
        {load.state === "ready" && (sent.length > 0 || links.length > 0) ? (
          <ul className="sb-list rounded-[12px] border border-line" aria-label="Invitations">
            {sent.map((row) => (
              <li key={row.id} className="sb-row">
                <span className="sb-row-main"><strong className="sb-mono">{short(row.peer_address)}</strong><span>By address · expires {formatDate(row.expires_at_unix)}</span></span>
                <span className="sb-row-end">
                  <Badge tone={row.status === "pending" ? "pending" : "neutral"}>{row.status}</Badge>
                  {row.status === "pending" ? <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy}
                    onClick={() => void run({ action: "revoke", invitation_id: row.id }, "Invitation revoked.")}>Revoke</button> : null}
                </span>
              </li>
            ))}
            {links.map((row) => (
              <li key={row.id} className="sb-row">
                <span className="sb-row-main"><strong>Invitation link</strong><span>{row.accepted_by ? `Used by ${short(row.accepted_by)}` : `Expires ${formatDate(row.expires_at_unix)}`}</span></span>
                <span className="sb-row-end">
                  <Badge tone={row.status === "pending" ? "pending" : "neutral"}>{row.status}</Badge>
                  {row.status === "pending" ? <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy}
                    onClick={() => void run({ action: "revoke_link", invitation_id: row.id }, "Invitation link revoked.")}>Revoke</button> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

export function BusinessTeam({ id }: { id: string }) {
  const { address } = useWorkspaces();
  const [load, setLoad] = useState<Load<OrganizationTeam>>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(() => { setLoad({ state: "loading" }); setRevision((n) => n + 1); }, []);
  useEffect(() => {
    const ctl = new AbortController();
    loadOrganizationTeam(id, address, undefined, ctl.signal)
      .then((data) => { if (!ctl.signal.aborted) setLoad({ state: "ready", data }); })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        setLoad({ state: "error", message: e instanceof OrganizationTeamReadError && e.kind === "denied" ? "Only owners and admins can see the team." : "The team couldn't be loaded." });
      });
    return () => ctl.abort();
  }, [id, address, revision]);
  const changed = (msg: string) => { setNotice(msg); refresh(); };

  return (
    <BusinessGate id={id} manage>
      {(business) => (
        <div className="sb-page">
          <PageHeader title="Team" description={`Who can see and act for ${business.name}.`} />
          {notice ? <p className="sb-alert" data-tone="success" role="status"><Check size={16} aria-hidden /> {notice}</p> : null}
          {load.state === "loading" ? <LoadingPanel label="Loading the team" rows={3} /> : null}
          {load.state === "error" ? <ErrorState title={load.message} onRetry={refresh}>Nothing was changed.</ErrorState> : null}
          {load.state === "ready" ? (
            load.data.members.length === 0 ? (
              <section className="sb-panel"><EmptyState icon={<UsersRound size={20} aria-hidden />} title="No members found">Refresh to check again.</EmptyState></section>
            ) : <Members business={business} address={address} team={load.data} onChanged={changed} />
          ) : null}
          <Invitations business={business} address={address} onChanged={setNotice} />
        </div>
      )}
    </BusinessGate>
  );
}
