"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Code2, Eye, EyeOff, Github, ShieldCheck, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/site-shell";
import { RoutingBoard } from "@/components/site/routing-board";
import { useSiteMotion } from "@/components/site/use-site-motion";
import { ClosingCta, Faq, SectionHead } from "@/components/site/parts";
import { GITHUB_ORG } from "@/lib/site-links";

/**
 * Public home. Every claim matches the privacy model: inside the shielded pool
 * the recipient and amount are hidden; deposits, withdrawals and the address
 * that submits a private payment are public. Testnet only.
 */

const FOUNDATIONS = ["Zero-knowledge proofs", "Any Stellar wallet", "EURC and USDC", "Open source"];

const STEPS = [
  { title: "Connect any Stellar wallet", body: "Varial, xBull, LOBSTR, Albedo, hardware wallets and more. Your private keys for payments are created on your device." },
  { title: "Add funds privately", body: "Move test EURC into the shielded pool. This step is public: the ledger shows your account and the amount." },
  { title: "Send privately", body: "Your browser proves the payment is valid without revealing who receives it or how much it is." },
  { title: "The recipient withdraws", body: "They take the money out to any Stellar address when they want. Withdrawals are public too." },
];

const HIDDEN = [
  ["Recipient", "Who you paid"],
  ["Amount", "How much you sent"],
  ["The link", "Which deposit paid which withdrawal"],
] as const;
const PUBLIC = [
  ["Deposits", "Your account and the amount you add"],
  ["Withdrawals", "The receiving account and the amount"],
  ["Your private payment", "That your address made one, and when"],
] as const;

const AUDIENCES = {
  people: {
    label: "For people",
    title: "Send money home without broadcasting it.",
    body: "Pay family and friends abroad in stablecoins. They see what you sent; the rest of the world doesn't see who received it or how much.",
    points: ["No account at StealthBridge holds your money", "Works with the Stellar wallet you already use", "A receipt that says exactly what was private"],
    href: "/send", cta: "StealthBridge Send",
  },
  business: {
    label: "For business",
    title: "Pay suppliers without publishing your books.",
    body: "Private payouts to contractors and partners abroad, with a second teammate approving before anything is sent and records you choose to show an auditor.",
    points: ["Team roles and invitations, live on Testnet", "API keys and webhooks, live on Testnet", "Private payouts with approvals: coming next"],
    href: "/business", cta: "StealthBridge Business",
  },
  developers: {
    label: "For developers",
    title: "The same private payments, in your product.",
    body: "An open-source TypeScript SDK and REST API. Private payments land in the SDK's next release, on the same code path the StealthBridge app uses.",
    points: ["Typed, validated API clients", "API keys and webhooks for your workspace", "Apache-2.0 licensed"],
    href: "/developers", cta: "StealthBridge for developers",
  },
} as const;
type Audience = keyof typeof AUDIENCES;

const BUILT_ON = [
  { Icon: ShieldCheck, title: "Zero-knowledge proofs", body: "Payments move through Stellar Private Payments, an open shielded pool on Stellar. Proofs, not promises, keep the details private." },
  { Icon: Wallet, title: "Any Stellar wallet", body: "Connect the wallet you already have. Your keys and your private notes stay on your device." },
  { Icon: Github, title: "Open source", body: "App, SDK, backend and contract verification are public. Anyone can check how money and data move." },
];

const FAQ = [
  ["Is this real money?", "No. StealthBridge runs on Stellar Testnet with test assets. The shielded pool it uses is unaudited, so real money stays off until audits and release checks pass."],
  ["What exactly is private?", "Inside the shielded pool, who receives a payment and how much it is. Adding funds to the pool and taking them out are public, and so is the address that submits a private payment: a shared StealthBridge relay address when Hide my address is on (the default), otherwise yours. With few people using the pool, timing and amounts can still link payments."],
  ["Which wallets work?", "Any Stellar wallet through Stellar Wallets Kit. Some wallets can't sign the message used to create your private keys; the app tells you what works with yours and offers a device key instead."],
  ["Can StealthBridge see my payments?", "No. Your keys, private notes and proofs never leave your device. Our servers keep your profile and saved recipients, not your payments."],
  ["Which stablecoins?", "EURC and USDC, each with its own private pool on Stellar Testnet."],
  ["Can I send privately today?", "Sending from the app opens as soon as the full flow works end to end on Stellar Testnet. Sign in now to see your account and receiving address."],
] as const;

export function Home() {
  const root = useRef<HTMLDivElement>(null);
  const [audience, setAudience] = useState<Audience>("people");
  useSiteMotion(root);
  const a = AUDIENCES[audience];

  return (
    <div ref={root}>
      <SiteShell current="home">
        {/* Hero */}
        <section className="sb-container-hero grid items-center gap-14 pb-24 pt-14 md:pt-20 lg:min-h-[760px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12 lg:pb-32">
          <div className="relative z-10 grid gap-7">
            <span data-intro className="sb-kicker">
              <span className="sb-dot" aria-hidden /> Private stablecoin payments on Stellar <span className="sb-kicker-rule" aria-hidden />
            </span>
            <h1 className="sb-display">
              <span data-intro className="block">Move value.</span>
              <span data-intro className="sb-accent block pb-[0.06em]">Not exposure.</span>
            </h1>
            <p data-intro className="sb-lead">
              Send stablecoins across borders without the public ledger showing who you paid or how much: EURC and USDC. Zero-knowledge proofs on Stellar, from the wallet you already have.
            </p>
            <div data-intro className="flex flex-wrap items-center gap-3 max-sm:[&>a]:w-full">
              <Link href="/app" className="sb-btn sb-btn-primary sb-btn-lg">
                Open the app <ArrowUpRight size={18} aria-hidden />
              </Link>
              <Link href="/privacy" className="sb-btn sb-btn-secondary sb-btn-lg">
                What the ledger sees <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
            <p data-intro className="flex items-center gap-2.5 text-sm text-ink-2">
              <ShieldCheck size={16} className="text-mint" aria-hidden /> Live on Stellar Testnet. No real money.
            </p>
          </div>
          <RoutingBoard />
        </section>

        {/* Foundations */}
        <section aria-label="Foundations" className="border-y border-line bg-[#071e25]">
          <div className="sb-container-hero grid grid-cols-2 items-center gap-x-6 gap-y-3 py-7 md:flex md:flex-wrap md:justify-between md:gap-x-10">
            <span className="col-span-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-3">Our foundations</span>
            {FOUNDATIONS.map((f) => (
              <strong key={f} className="text-[15px] font-semibold text-ink-2">{f}</strong>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="sb-section" aria-labelledby="how-title" id="how">
          <div className="sb-container">
            <SectionHead id="how-title" kicker="How it works" title={<>Four steps.<br />One private payment.</>} lead="Money enters a shielded pool on Stellar, moves privately inside it, and leaves to any Stellar address." />
            <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(({ title, body }, i) => (
                <li key={title} data-reveal className="sb-panel grid content-start gap-4 !p-6">
                  <span className="font-display text-[32px] font-semibold leading-none tracking-[-0.03em] text-mint">0{i + 1}</span>
                  <h3 className="sb-h3 !text-[20px]">{title}</h3>
                  <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* What the ledger sees */}
        <section className="sb-section pt-0" aria-labelledby="privacy-title" id="privacy">
          <div className="sb-container">
            <SectionHead id="privacy-title" kicker="What the ledger sees" title={<>Private where it matters.<br />Honest where it isn&apos;t.</>} lead="Stellar is a public ledger. This is exactly what a private payment hides, and what stays visible." />
            <div className="grid gap-4 lg:grid-cols-2">
              {([["Hidden by the shielded pool", EyeOff, HIDDEN, "private"], ["Public on Stellar", Eye, PUBLIC, "public"]] as const).map(([label, Icon, rows, tone]) => (
                <div key={label} data-reveal className="sb-panel !p-7">
                  <div className="mb-4 flex items-center gap-3">
                    <Icon size={18} className={tone === "private" ? "text-mint" : "text-public"} aria-hidden />
                    <h3 className="sb-h3 !text-[20px]">{label}</h3>
                    <span className="sb-badge ml-auto" data-tone={tone}>{tone === "private" ? "Hidden" : "Public"}</span>
                  </div>
                  <dl className="m-0 divide-y divide-line">
                    {rows.map(([k, v]) => (
                      <div key={k} className="grid gap-1 py-3.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
                        <dt className="text-ink-2">{k}</dt>
                        <dd className="m-0 font-medium">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
            <p data-reveal className="mt-6 max-w-[65ch] text-[15px] text-ink-2">
              Privacy grows with the number of people using the pool. With few users, timing and amounts can link a deposit to a withdrawal.{" "}
              <Link href="/privacy" className="sb-link !min-h-0">See exactly what the ledger sees <ArrowRight size={14} aria-hidden /></Link>
            </p>
          </div>
        </section>

        {/* Who it's for */}
        <section className="sb-section pt-0" aria-labelledby="who-title" id="who">
          <div className="sb-container">
            <SectionHead id="who-title" kicker="Who it's for" title={<>One payment system.<br />Three ways in.</>} />
            <div data-reveal className="grid gap-6">
              <div className="sb-tabs w-fit max-w-full overflow-x-auto [&>button]:whitespace-nowrap" role="tablist" aria-label="Audience">
                {(Object.keys(AUDIENCES) as Audience[]).map((k) => (
                  <button key={k} type="button" role="tab" id={`tab-${k}`} aria-controls="audience-panel" aria-selected={audience === k} tabIndex={audience === k ? 0 : -1} onClick={() => setAudience(k)}
                    onKeyDown={(e) => {
                      const keys = Object.keys(AUDIENCES) as Audience[];
                      const i = keys.indexOf(audience);
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        const next = keys[(i + (e.key === "ArrowRight" ? 1 : keys.length - 1)) % keys.length];
                        setAudience(next);
                        document.getElementById(`tab-${next}`)?.focus();
                      }
                    }}>
                    {AUDIENCES[k].label}
                  </button>
                ))}
              </div>
              <div id="audience-panel" role="tabpanel" aria-labelledby={`tab-${audience}`} className="sb-panel grid gap-8 !p-8 md:grid-cols-[1.2fr_1fr] md:!p-10">
                <div className="grid content-start gap-4">
                  <h3 className="sb-h3">{a.title}</h3>
                  <p className="sb-body text-ink-2">{a.body}</p>
                </div>
                <div className="grid content-start gap-4">
                  <ul className="m-0 grid list-none content-start gap-3 p-0">
                    {a.points.map((p) => (
                      <li key={p} className="flex items-center gap-3 rounded-[12px] border border-line px-4 py-3.5 text-[15px]">
                        <span className="sb-dot" aria-hidden /> {p}
                      </li>
                    ))}
                  </ul>
                  <Link href={a.href} className="sb-link">{a.cta} <ArrowRight size={15} aria-hidden /></Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Built on Stellar (the one light section) */}
        <section className="sb-paper sb-section" aria-labelledby="built-title">
          <div className="sb-container">
            <SectionHead id="built-title" kicker="Built on Stellar" title="Privacy you can reason about." lead="No custom cryptography, no hidden server. Open components you can verify." />
            <div className="grid gap-4 md:grid-cols-3">
              {BUILT_ON.map(({ Icon, title, body }) => (
                <article key={title} data-reveal className="sb-paper-card grid content-start gap-4">
                  <Icon size={22} className="text-paper-accent" aria-hidden />
                  <h3 className="sb-h3 !text-[22px] text-paper-ink">{title}</h3>
                  <p className="text-[15px] leading-relaxed">{body}</p>
                </article>
              ))}
            </div>
            <a data-reveal href={GITHUB_ORG} target="_blank" rel="noreferrer" className="mt-8 inline-flex min-h-11 items-center gap-2 font-semibold text-paper-accent hover:underline">
              <Github size={18} aria-hidden /> Read the code on GitHub <ArrowUpRight size={16} aria-hidden />
            </a>
          </div>
        </section>

        <Faq items={FAQ} />

        <ClosingCta kicker="The next chapter of payments" title={<>The future of payments<br />doesn&apos;t need an audience.</>} href="/app" label="Open the app"
          note={<><Code2 size={16} className="mr-2 inline align-[-3px]" aria-hidden />Developers: <Link href="/developers" className="font-semibold text-mint hover:underline">build with the open-source StealthBridge SDK</Link>.</>} />
      </SiteShell>
    </div>
  );
}
