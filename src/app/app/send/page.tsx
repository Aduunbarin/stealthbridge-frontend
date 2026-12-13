import type { Metadata } from "next";
import Link from "next/link";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { SendFlow } from "@/components/app/send-flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send privately", robots: { index: false, follow: false } };

export default async function AppSend({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const identity = await requireWalletIdentity();
  const { to } = await searchParams;
  return (
    <div className="sb-page max-w-[640px]">
      <PageHeader title="Send privately" description="The recipient and the amount stay hidden on the public ledger." actions={<Link href="/app/recipients" className="sb-btn sb-btn-ghost sb-btn-sm">Saved recipients</Link>} />
      <SendFlow address={identity.address} initialTo={typeof to === "string" && /^G[A-Z2-7]{55}$/.test(to) ? to : ""} />
    </div>
  );
}
