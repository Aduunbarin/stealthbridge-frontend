import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { WithdrawFlow } from "@/components/app/withdraw-flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Move to public balance", robots: { index: false, follow: false } };

export default async function Withdraw() {
  const identity = await requireWalletIdentity();
  return (
    <div className="sb-page max-w-[640px]">
      <PageHeader title="Move to public balance" description="Take test EURC or USDC out of the shielded pool to your own Stellar account." />
      <WithdrawFlow address={identity.address} />
    </div>
  );
}
