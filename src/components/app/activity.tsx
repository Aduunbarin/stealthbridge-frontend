"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileQuestion, Receipt as ReceiptIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/ui/states";
import { ConfirmedReceipt, PrivateUnavailable, UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { ReceiptList, receiptTitle } from "@/components/app/receipt-list";

/** Activity and receipts: only payments the chain has confirmed, read from this device's notes. */
export function Activity() {
  const { status, data } = usePrivatePayments();
  return (
    <div className="sb-page">
      <PageHeader title="Activity" description="Your private payments, each with a receipt of what was private and what was public." />
      {status.state === "unavailable" ? <section className="sb-panel"><PrivateUnavailable title="Activity unavailable" /></section>
        : status.state !== "ready" ? <UnlockPrivate /> : (
        <section className="sb-panel sb-card-flush">
          {data.receipts.length ? <ReceiptList receipts={data.receipts} /> : (
            <EmptyState icon={<ReceiptIcon size={20} aria-hidden />} title="No payments yet"
              action={<Link href="/app/shield" className="sb-btn sb-btn-secondary">Add funds privately</Link>}>
              Each payment appears here once Stellar confirms it, never before.
            </EmptyState>
          )}
        </section>
      )}
    </div>
  );
}

/** One receipt, from this device's records. */
export function ReceiptDetail() {
  const { id } = useParams<{ id: string }>();
  const { status, data } = usePrivatePayments();
  const receipt = data.receipts.find((r) => r.id === decodeURIComponent(id));
  return (
    <div className="sb-page max-w-[640px]">
      <PageHeader title={receipt ? receiptTitle(receipt) : "Receipt"} />
      {status.state !== "ready" ? <UnlockPrivate /> : receipt ? (
        <section className="sb-panel md:!p-8"><ConfirmedReceipt receipt={receipt} /></section>
      ) : (
        <section className="sb-panel">
          <EmptyState icon={<FileQuestion size={20} aria-hidden />} title="We can't find this payment"
            action={<Link href="/app/activity" className="sb-btn sb-btn-secondary">Back to activity</Link>}>
            Receipts come from payments confirmed on Stellar and stored on this device.
          </EmptyState>
        </section>
      )}
    </div>
  );
}
