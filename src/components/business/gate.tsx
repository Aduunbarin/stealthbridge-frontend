"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, Lock } from "lucide-react";
import { canManage, useBusiness, useWorkspaces, type BusinessWorkspace } from "@/lib/workspaces";
import { EmptyState, ErrorState, LoadingPanel } from "@/components/ui/states";

/**
 * Renders a business screen only for a member of that business, from the
 * backend's membership records. `manage` limits it to owners and admins.
 */
export function BusinessGate({ id, manage = false, children }: { id: string; manage?: boolean; children: (b: BusinessWorkspace) => ReactNode }) {
  const business = useBusiness(id);
  const { list, reload } = useWorkspaces();
  if (business === undefined) return <div className="sb-page"><LoadingPanel label="Loading this business" /></div>;
  if (business === null) {
    return (
      <div className="sb-page">
        {list.state === "error" ? (
          <ErrorState title="We couldn't load your businesses." onRetry={reload}>Nothing was changed.</ErrorState>
        ) : (
          <section className="sb-panel">
            <EmptyState icon={<Building2 size={20} aria-hidden />} title="You're not a member of this business"
              action={<Link href="/app/business" className="sb-btn sb-btn-secondary">Your businesses</Link>}>
              Ask an owner or admin for an invitation, or switch to a business you belong to.
            </EmptyState>
          </section>
        )}
      </div>
    );
  }
  if (manage && !canManage(business.role)) {
    return (
      <div className="sb-page">
        <section className="sb-panel">
          <EmptyState icon={<Lock size={20} aria-hidden />} title="Owners and admins only"
            action={<Link href={`/app/business/${id}`} className="sb-btn sb-btn-secondary">Back to overview</Link>}>
            Your role in {business.name} is {business.role}. Ask an owner or admin if you need access.
          </EmptyState>
        </section>
      </div>
    );
  }
  return <>{children(business)}</>;
}

export const ROLE_LABEL = { owner: "Owner", admin: "Admin", operator: "Operator", approver: "Approver", viewer: "Viewer" } as const;
export const ROLE_HELP = {
  owner: "Manages everything, including admins.",
  admin: "Manages the team (except owners and admins), API keys and webhooks.",
  operator: "Asks for payouts.",
  approver: "Approves payouts someone else asked for, and sends them.",
  viewer: "Sees the workspace. Can't change anything.",
} as const;

export function formatDate(unix: number) {
  return new Date(unix * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
