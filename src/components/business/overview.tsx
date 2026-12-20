"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Banknote, Building2, Code2, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { loadOrganizationTeam } from "@/lib/organization-team";
import { canManage, useWorkspaces } from "@/lib/workspaces";
import { BusinessGate, ROLE_HELP, ROLE_LABEL } from "./gate";

type Size = { state: "loading" } | { state: "ready"; count: number; more: boolean } | { state: "hidden" } | { state: "error" };

function TeamSize({ id, address, manage }: { id: string; address: string; manage: boolean }) {
  const [size, setSize] = useState<Size>(manage ? { state: "loading" } : { state: "hidden" });
  useEffect(() => {
    if (!manage) return;
    const ctl = new AbortController();
    loadOrganizationTeam(id, address, undefined, ctl.signal)
      .then((t) => { if (!ctl.signal.aborted) setSize({ state: "ready", count: t.members.length, more: t.next_cursor !== null }); })
      .catch(() => { if (!ctl.signal.aborted) setSize({ state: "error" }); });
    return () => ctl.abort();
  }, [id, address, manage]);
  if (size.state === "hidden") return <span className="text-ink-2">Visible to owners and admins</span>;
  if (size.state === "loading") return <span className="sb-skeleton inline-block h-5 w-16" role="status" aria-label="Loading team size" />;
  if (size.state === "error") return <span className="text-ink-2">Couldn&apos;t load</span>;
  return <span>{size.count}{size.more ? "+" : ""} {size.count === 1 && !size.more ? "member" : "members"}</span>;
}

export function BusinessOverview({ id }: { id: string }) {
  const { address } = useWorkspaces();
  return (
    <BusinessGate id={id}>
      {(b) => {
        const manage = canManage(b.role);
        const actions = [
          ...(manage ? [{ href: `/app/business/${id}/team`, Icon: UserPlus, title: "Invite your team", body: "Add teammates by Stellar address or with an invitation link, then give each one a role." }] : []),
          ...(manage ? [{ href: `/app/business/${id}/developers`, Icon: Code2, title: "Connect your systems", body: "Create an API key and register a webhook endpoint." }] : []),
          { href: `/app/business/${id}/payouts`, Icon: Banknote, title: "Private payouts", body: "Pay suppliers and contractors privately. A teammate approves each payment." },
        ];
        return (
          <div className="sb-page">
            <PageHeader title={b.name} description="Your business workspace on Stellar Testnet." />
            <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="org-facts">
              <h2 id="org-facts" className="sb-sr-only">About this business</h2>
              <div className="flex flex-wrap items-center gap-4">
                <span className="sb-org-icon"><Building2 size={20} aria-hidden /></span>
                <Badge tone={b.status === "active" ? "private" : "public"}>{b.status === "active" ? "Active on Testnet" : "Awaiting review"}</Badge>
                <Badge tone="public">Unverified (Testnet)</Badge>
              </div>
              <dl className="sb-details !mt-0">
                <dt>Your role</dt><dd><strong>{ROLE_LABEL[b.role]}</strong> <span className="text-ink-2">· {ROLE_HELP[b.role]}</span></dd>
                <dt>Team</dt><dd><TeamSize id={id} address={address} manage={manage} /></dd>
                <dt>Payments</dt><dd className="text-ink-2">Test money only. The person who approves a payout sends it from their own private balance.</dd>
              </dl>
            </section>
            <section aria-labelledby="next-title" className="grid gap-4">
              <h2 id="next-title" className="sb-section-title">Next steps</h2>
              <div className="grid gap-4 md:grid-cols-3">
                {actions.map(({ href, Icon, title, body }) => (
                  <Link key={href} href={href} className="sb-panel group grid content-start gap-3 !p-6 transition-colors hover:border-line-strong">
                    <Icon size={20} className="text-mint" aria-hidden />
                    <strong className="text-[17px] font-semibold">{title}</strong>
                    <span className="text-[15px] text-ink-2">{body}</span>
                    <span className="sb-link !min-h-0">Open <ArrowRight size={14} aria-hidden /></span>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        );
      }}
    </BusinessGate>
  );
}
