import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { Receive } from "@/components/app/receive";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receive", robots: { index: false, follow: false } };

export default async function ReceivePage() {
  const identity = await requireWalletIdentity();
  return (
    <div className="sb-page">
      <PageHeader title="Receive" description="Share your address or a payment link. A private payment is visible only to you and the sender." />
      <Receive address={identity.address} />
    </div>
  );
}
