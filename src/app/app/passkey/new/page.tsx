import type { Metadata } from "next";
import { requireWalletIdentity } from "@/lib/auth-server";
import { PageHeader } from "@/components/app/page-header";
import { PasskeyOnboarding } from "@/components/passkey/onboarding";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create an account with a passkey", robots: { index: false, follow: false } };

export default async function NewPasskeyAccount() {
  const identity = await requireWalletIdentity();
  return (
    <div className="sb-page max-w-[680px]">
      <PageHeader title="Create an account with a passkey" description="Pay with a passkey on this device instead of approving each payment in a wallet." />
      <PasskeyOnboarding address={identity.address} />
    </div>
  );
}
