import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site/site-shell";
import { GITHUB_ORG, SDK_INSTALL } from "@/lib/site-links";

const title = "StealthBridge guides for Testnet payments";
const description = "Learn to send and receive test stablecoins, recover access, approve a payout and start integrating the StealthBridge SDK.";
export const metadata: Metadata = {
  title, description,
  alternates: { canonical: "/docs" },
  openGraph: { title, description, url: "/docs", type: "website" },
};

const sdk = GITHUB_ORG + "/stealthbridge-sdk";
const backend = GITHUB_ORG + "/stealthbridge-backend";
const topics = [
  ["start", "Getting started"],
  ["privacy", "Privacy"],
  ["recovery", "Recovery"],
  ["business", "Business basics"],
  ["developers", "Developers"],
] as const;

export default function Guides() {
  return (
    <SiteShell current="docs">
      <div className="sb-container py-16 md:py-24">
        <p className="sb-kicker">Stellar Testnet · Test assets only</p>
        <h1 className="sb-h1 mt-4">Payment guides</h1>
        <div className="mt-10 grid gap-10 md:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label="Guide topics">
            <ol className="sticky top-28 m-0 list-none p-0">
              {topics.map(([id, label], i) => (
                <li key={id} className="border-b border-line">
                  <a href={"#" + id} className="flex min-h-12 items-center gap-4 hover:text-mint">
                    <span aria-hidden className="font-mono text-sm text-mint">0{i + 1}</span>{label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <article className="sb-body grid min-w-0 gap-12 [&_section]:scroll-mt-28 [&_h2]:mb-4 [&_h2]:text-ink [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:text-mint [&_a]:underline">
            <section id="start" tabIndex={-1}>
              <h2 className="sb-h3">Getting started</h2>
              <ol className="grid list-decimal gap-3 pl-5">
                <li>Connect your Testnet wallet. Unlock your private balance and check your recovery options before adding funds.</li>
                <li>Choose Add funds and select test EURC or USDC. Check the asset and amount before approving the public deposit.</li>
                <li>To receive a payment, open Receive and share your private receiving address with the sender. Keep your backup to yourself.</li>
                <li>To pay someone, open Send, check their receiving address and review the amount. Wait for confirmation in Activity. If the connection drops, check Activity and your balance before trying again.</li>
                <li>To move funds out, choose Withdraw and check the destination carefully. The account and amount will be public.</li>
              </ol>
              <Link href="/app">Open the app</Link>
            </section>
            <section id="privacy" tabIndex={-1}>
              <h2 className="sb-h3">Privacy</h2>
              <p>Deposits and withdrawals are public. Inside the pool, the ledger hides the recipient and amount. Anyone can still see when a payment was submitted and which account paid the fee.</p>
              <p>When few people use a pool, similar amounts and timing can link a deposit to a withdrawal. The optional relay submits from a shared account. It can see your network address and the transaction. It cannot guarantee anonymity.</p>
              <Link href="/privacy">See what appears on the ledger</Link>
            </section>
            <section id="recovery" tabIndex={-1}>
              <h2 className="sb-h3">Recovery</h2>
              <p>Before changing devices, check Settings on the original device. Save an encrypted backup if offered and keep its password separately. Reconnect the same wallet or use your passkey on the new device. Restore the backup if prompted, then allow time for your balance to update.</p>
              <p>Regaining access to a wallet alone may leave private funds inaccessible. Keep the original device until you have checked your balance on the new one. Never send a backup or password to support.</p>
              <Link href="/app/settings">Check recovery settings</Link>
            </section>
            <section id="business" tabIndex={-1}>
              <h2 className="sb-h3">Business basics</h2>
              <p>Open Business, choose a workspace and check your role. A teammate can request a payout and a different authorised person reviews it. Check the recipient, asset and amount before approval. Approval alone does not confirm payment. Check the final receipt.</p>
              <Link href="/business">Explore business payments</Link>
            </section>
            <section id="developers" tabIndex={-1}>
              <h2 className="sb-h3">Developers</h2>
              <p>Install the SDK and start with the Testnet quickstart. Keep signing and private payment data on the user’s device.</p>
              <pre className="sb-code overflow-x-auto"><code>{SDK_INSTALL}</code></pre>
              <p>For webhooks, verify the signature against the original request body and handle repeated deliveries without repeating the payment. Keep signing secrets on your server.</p>
              <ul className="list-none p-0">
                <li><Link href="/developers#quickstart">Quickstart</Link></li>
                <li><a href={backend + "/blob/main/api/openapi.yaml"}>API reference</a></li>
                <li><a href={backend + "#webhook-retries"}>Webhook delivery and retries</a></li>
                <li><a href={sdk + "/actions/workflows/ci.yml"}>Generated SDK reference</a> — download the api-reference artifact from a successful build.</li>
                <li><a href={sdk + "/tree/main/examples/node"}>Node example</a></li>
                <li><a href={sdk + "/tree/main/examples/nextjs-starter"}>Next.js starter for Testnet</a></li>
              </ul>
            </section>
          </article>
        </div>
      </div>
    </SiteShell>
  );
}
