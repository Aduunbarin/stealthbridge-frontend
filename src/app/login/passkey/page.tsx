import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PasskeyStart } from "@/components/passkey/start";
import { SiteShell } from "@/components/site/site-shell";
import { currentWalletIdentity } from "@/lib/auth-server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Use a passkey — StealthBridge", description: "Sign in to StealthBridge with a passkey. No wallet needed.", robots: { index: false, follow: false } };

export default async function PasskeyLogin() {
  if (await currentWalletIdentity()) redirect("/app");
  return (
    <SiteShell current="login">
      <div className="sb-container grid min-h-[calc(100dvh-16rem)] place-items-center py-16">
        <div className="sb-glass w-full max-w-[520px] p-8 md:p-10">
          <span className="sb-kicker">Stellar Testnet</span>
          <h1 className="sb-h1 mt-4">Use a passkey</h1>
          <p className="mb-8 mt-3 text-[16px] text-ink-2">No wallet and no seed phrase. Your passkey signs you in and approves adding funds.</p>
          <PasskeyStart />
        </div>
      </div>
    </SiteShell>
  );
}
