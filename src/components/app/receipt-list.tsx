"use client";
import Link from "next/link";
import type { Receipt } from "@/lib/private-payments";
import { Badge } from "@/components/ui/badge";

const KIND: Record<Receipt["kind"], string> = {
  shield: "Added to private balance",
  "private-send": "Sent privately",
  "private-receive": "Received privately",
  withdraw: "Moved to public balance",
  register: "Turned on private receiving",
};

export const receiptTitle = (r: Receipt) => KIND[r.kind] ?? r.kind;

/** Confirmed payments from this device's notes, newest first. */
export function ReceiptList({ receipts }: { receipts: readonly Receipt[] }) {
  return (
    <ul className="m-0 grid list-none p-0" data-testid="receipt-list">
      {receipts.map((r) => (
        <li key={r.id} className="border-b border-line last:border-0">
          <Link href={`/app/activity/${encodeURIComponent(r.id)}`} className="flex flex-wrap items-baseline justify-between gap-3 px-5 py-4 hover:bg-white/[0.02]">
            <span className="grid gap-1">
              <span className="font-medium">{receiptTitle(r)}</span>
              <span className="text-[13px] text-ink-3">{new Date(r.confirmedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>
            </span>
            <span className="flex items-center gap-3">
              {r.kind === "register" ? null : <span className="sb-amount">{r.amount} {r.asset}</span>}
              {r.senderHidden ? <Badge tone="private">Sender hidden</Badge> : null}
              <Badge tone={r.kind === "shield" || r.kind === "withdraw" || r.kind === "register" ? "public" : "private"}>
                {r.kind === "shield" || r.kind === "withdraw" || r.kind === "register" ? "Public step" : "Private"}
              </Badge>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
