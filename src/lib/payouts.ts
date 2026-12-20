"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPayoutsClient, type Payout, type PayoutRole, type PayoutStatus } from "@stealthbridge/sdk/business";
import type { BadgeTone } from "@/components/ui/badge";
import { privateErrorMessage } from "@/lib/private-payments";

export type { Payout, PayoutRole };
export const payoutsClient = createPayoutsClient();

/** Mirrors the backend's rule, for what to offer; the backend decides. */
export const canRequest = (r: PayoutRole | null) => r === "owner" || r === "admin" || r === "operator";
export const canApprove = (r: PayoutRole | null) => r === "owner" || r === "admin" || r === "approver";

export const PAYOUT_STATUS: Record<PayoutStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Needs approval", tone: "pending" },
  approved: { label: "Approved, not sent", tone: "pending" },
  submitted: { label: "Waiting for Stellar", tone: "pending" },
  sent: { label: "Sent", tone: "private" },
  failed: { label: "Failed, not sent", tone: "failed" },
  rejected: { label: "Rejected", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

/** The ledger says the transaction failed, so paying again is safe. Any other failure needs a person to look. */
export const noMoneyMoved = (p: Payout) => p.status === "failed" && p.failure === "transaction_failed";

type List = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; role: PayoutRole | null; payouts: Payout[] };

/** A business's payouts from the service; asks again while one is waiting for Stellar. */
export function usePayouts(organizationId: string) {
  const [list, setList] = useState<List>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const ctl = new AbortController();
    payoutsClient.list(organizationId, ctl.signal)
      .then((r) => { if (!ctl.signal.aborted) setList({ state: "ready", ...r }); })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setList((l) => (l.state === "ready" ? l : { state: "error", message: privateErrorMessage(e) })); });
    return () => ctl.abort();
  }, [organizationId, revision]);
  const waiting = list.state === "ready" && list.payouts.some((p) => p.status === "submitted");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(reload, 10_000);
    return () => clearInterval(t);
  }, [waiting, reload]);
  return useMemo(() => ({ list, reload }), [list, reload]);
}

export const shortRecipient = (r: string) => (r.startsWith("sbz1:") ? `${r.slice(0, 13)}…${r.slice(-4)}` : `${r.slice(0, 6)}…${r.slice(-6)}`);
