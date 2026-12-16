import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { Account } from "@/components/settings/account";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account settings", robots: { index: false, follow: false } };
export default async function SettingsPage() {
  const account = await requireWalletIdentity();
  return <Account address={account.address} />;
}
