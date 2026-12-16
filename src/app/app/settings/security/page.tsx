import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { Security } from "@/components/settings/security";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Security and recovery", robots: { index: false, follow: false } };
export default async function SecurityPage() {
  const account = await requireWalletIdentity();
  return <Security address={account.address} />;
}
