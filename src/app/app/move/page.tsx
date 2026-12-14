import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { MoveFlow } from "@/components/app/move-flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Move to the updated pool", robots: { index: false, follow: false } };

export default async function Move() {
  const identity = await requireWalletIdentity();
  return (
    <div className="sb-page max-w-[640px]">
      <PageHeader title="Move to the updated pool" description="Move private funds from the previous pool to the updated one. Both steps are public." />
      <MoveFlow address={identity.address} />
    </div>
  );
}
