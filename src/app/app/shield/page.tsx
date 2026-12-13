import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { ShieldFlow } from "@/components/app/shield-flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add funds privately", robots: { index: false, follow: false } };

export default async function Shield() {
  const identity = await requireWalletIdentity();
  return (
    <div className="sb-page max-w-[640px]">
      <PageHeader title="Add funds privately" description="Move test EURC or USDC into the shielded pool so you can send it privately." />
      <ShieldFlow address={identity.address} />
    </div>
  );
}
