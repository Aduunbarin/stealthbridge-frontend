import type { Metadata } from "next";
import Link from "next/link";
import { RecoverPasskey } from "@/components/passkey/recover";
import { SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = { title: "Recover your account — StealthBridge", description: "Open your private balance on a new device.", robots: { index: false, follow: false } };

const LINK = "font-semibold text-mint underline-offset-4 hover:underline";

/** One place that says how to get back to private funds, for every kind of account, and what can't be recovered. */
export default function Recovery() {
  return (
    <SiteShell current="login">
      <div className="sb-container grid max-w-[760px] gap-8 py-16">
        <header className="grid gap-3">
          <span className="sb-kicker">Stellar Testnet</span>
          <h1 className="sb-h1">Recover your account</h1>
          <p className="m-0 text-[17px] text-ink-2">Your private funds are in the pool on Stellar, not on your device. To see and spend them you need your private keys. How you get those back depends on how you signed up.</p>
        </header>

        <section className="sb-panel grid gap-3 md:!p-8" aria-labelledby="case-wallet">
          <h2 id="case-wallet" className="sb-h3">I use a wallet that signs messages</h2>
          <p className="m-0 text-ink-2">For example Varial or xBull. <Link className={LINK} href="/login">Sign in</Link> with the same wallet account and unlock your private balance. The wallet creates the same private keys again. You don&apos;t need a backup file.</p>
        </section>

        <section className="sb-panel grid gap-3 md:!p-8" aria-labelledby="case-device">
          <h2 id="case-device" className="sb-h3">My wallet can&apos;t sign messages</h2>
          <p className="m-0 text-ink-2">For example Albedo and hardware wallets. Your private keys were kept on your old device. <Link className={LINK} href="/login">Sign in</Link>, open Settings, then Security and recovery, and choose Restore from backup.</p>
          <p className="m-0 text-ink-2"><strong className="text-ink">Without the backup file and the old device, those private funds can&apos;t be recovered.</strong> Not by you, and not by us.</p>
        </section>

        <section className="sb-panel grid gap-4 md:!p-8" aria-labelledby="case-passkey">
          <h2 id="case-passkey" className="sb-h3">I use a passkey</h2>
          <p className="m-0 text-ink-2"><strong className="text-ink">You still have the passkey</strong> (it may sync through your password manager): sign in the way you did before, with <Link className={LINK} href="/login/passkey">your passkey</Link> or <Link className={LINK} href="/login">your wallet</Link>, and open your passkey account. If the passkey can&apos;t recreate your private keys on the new device, you&apos;re asked for your backup file.</p>
          <p className="m-0 text-ink-2"><strong className="text-ink">You lost the passkey and your wallet is the recovery key:</strong> on a device that still has your account, sign in with that wallet, open Settings, then Security and recovery, and replace the passkey.</p>
          <p className="m-0 text-ink-2"><strong className="text-ink">You lost the passkey and have a recovery key file:</strong> open it here, together with the backup of your private keys. You make a new passkey, and the old one stops working.</p>
          <RecoverPasskey />
          <p className="m-0 text-ink-2">Without the recovery key, a lost passkey can&apos;t be replaced. Without your private keys (from the passkey or the backup file), private funds can&apos;t be recovered.</p>
        </section>

        <section className="grid gap-3" aria-labelledby="after">
          <h2 id="after" className="sb-h3">After you&apos;re back in</h2>
          <p className="m-0 text-ink-2">The app reads the pool&apos;s public history, including the older part from our history service, and finds the payments your keys can open. The history service never sees your keys or your balance. If what it sends doesn&apos;t match Stellar&apos;s own record, the app stops and tells you instead of showing a wrong balance. Receipts from the old device don&apos;t come back.</p>
        </section>
      </div>
    </SiteShell>
  );
}
