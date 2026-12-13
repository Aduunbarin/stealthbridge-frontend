import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { ReceiptDetail } from "@/components/app/activity";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false } };

/** A receipt is built from this device's notes and the confirmed transaction. */
export default async function ReceiptPage() {
  await requireWalletIdentity();
  return <ReceiptDetail />;
}
