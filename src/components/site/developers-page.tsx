"use client";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight, ArrowUpRight, Boxes, Github, KeyRound, Map as MapIcon, Package, Webhook } from "lucide-react";
import { SiteShell } from "@/components/site/site-shell";
import { ClosingCta, Faq, PageHero, SectionHead } from "@/components/site/parts";
import { ambientLoop, gsap, heroIntro, playOnce, revealOnScroll, usePageMotion } from "@/lib/motion";
import { GITHUB_ORG, NPM_PACKAGE_URL, REPOS, ROADMAP_URL, SDK_INSTALL } from "@/lib/site-links";

/** Exports of the published package, checked against 0.4.0. */
const HERO_SNIPPET = [
  'import { AssetAmount, canonicalStellarAccountAddress } from "@stealthbridge/sdk";',
  "",
  "const to = canonicalStellarAccountAddress(input); // null if invalid",
  'const amount = AssetAmount.parse(EURC, "12.50");   // exact decimals',
];

const QUICKSTART = `import { AssetAmount, canonicalStellarAccountAddress } from "@stealthbridge/sdk";

// Testnet EURC; USDC has its own pool.
const EURC = {
  network: "testnet",
  kind: "stellar-classic",
  identifier: "EURC:GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
  decimals: 7,
} as const;

const to = canonicalStellarAccountAddress("GB3Q…ZTVO"); // a G… address, or null
const amount = AssetAmount.parse(EURC, "12.50");           // never a float
console.log(amount.format(), amount.minorUnits);            // "12.5" 125000000n`;

const STACK = [
  { name: "Your app", note: "Web, mobile or backend" },
  { name: "StealthBridge SDK", note: "Typed clients, validators, wallets" },
  { name: "Stellar private pool", note: "Stellar Private Payments (Nethermind)" },
  { name: "Stellar", note: "Testnet" },
] as const;

const SDK_TODAY = [
  "Validate Stellar addresses and exact stablecoin amounts, without floating point",
  "Typed, validated clients for the StealthBridge API: profiles, organisations, team invitations",
  "Strict validators for every response, so a bad payload fails loudly",
];
const SDK_PRIVATE = [
  "Shield, send privately, sync notes and withdraw, with proofs made on the user's device",
  "One signer interface for any Stellar wallet through Stellar Wallets Kit",
  "Receipts that say what was private and what was public",
];

/** One private payment, end to end. Each step names the module that does it; keep in step with the ARCHITECTURE.md diagrams. */
const FLOW = [
  { where: "device", title: "Add funds", by: "@stealthbridge/sdk/private", text: "The wallet or passkey approves a deposit into the pool. Keys are derived and kept in the browser.", seen: "Public: the depositing account and the amount." },
  { where: "device", title: "Prove", by: "stellar-private-payments 0.5.0", text: "The browser builds the payment and its zero-knowledge proof. The recipient's note is encrypted to their key.", seen: "Nothing has left the device." },
  { where: "server", title: "Hide the sender", by: "private_relay.rs (optional)", text: "The relay checks the transaction and signs it as a shared account.", seen: "The relay gets an anonymous token, not the user's sign-in. It sees the transaction and the device's IP address. Never keys or private amounts." },
  { where: "public", title: "Settle", by: "Pool contract and proof verifier", text: "Stellar checks the proof and records the new notes, encrypted.", seen: "Public: a pool transaction, its time and the submitting account. Not to whom or how much." },
  { where: "device", title: "Receive", by: "@stealthbridge/sdk/private", text: "The recipient's browser scans public pool events and decrypts its own notes.", seen: "Only the recipient learns the payment arrived." },
  { where: "public", title: "Withdraw", by: "Pool contract and asset contract", text: "Funds leave the pool to a Stellar address.", seen: "Public: the receiving account and the amount." },
] as const;
const WHERE = { device: ["On the user's device", "private"], server: ["StealthBridge server", "info"], public: ["Public on Stellar", "public"] } as const;

const FAQ = [
  ["Can I send private payments from the SDK today?", "Yes, on Stellar Testnet with test assets, from @stealthbridge/sdk/private since version 0.4.0. The StealthBridge app uses the same code. The API can still change before 1.0."],
  ["Which network?", "Stellar Testnet only, with test assets. The shielded pool is an unaudited developer preview, so mainnet stays off until it is audited."],
  ["Where do proofs run?", "On the user's device, in the browser. Keys and notes never reach StealthBridge servers. If you use the relay to hide the sender, it receives the finished transaction with its proof, which is what Stellar receives too."],
  ["What licence?", "All four repositories are licensed under Apache-2.0."],
] as const;

function CodeStack() {
  const chars = Array.from(`$ ${SDK_INSTALL}`);
  return (
    <figure className="relative m-0 grid w-full gap-4" aria-label={`Illustration: install the SDK with ${SDK_INSTALL}; it sits between your app and Stellar's private pool`}>
      <div data-m data-board className="sb-glass relative z-10 overflow-hidden !rounded-[18px]" aria-hidden>
        <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
          <span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-white/15" />
          <span className="ml-2 text-[12px] text-ink-3">terminal</span>
        </div>
        <pre className="sb-code m-0 !border-0 !bg-transparent">
          <code>
            <span className="text-mint">{chars.map((c, i) => <span key={i} data-m data-char>{c}</span>)}</span>
            <span className="sb-caret" data-m data-caret />
            {"\n\n"}
            {HERO_SNIPPET.map((line, i) => <span key={i} data-m data-code-line className="block min-h-[1.6em]">{line}</span>)}
          </code>
        </pre>
      </div>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 md:grid-cols-4" aria-hidden>
        {STACK.map(({ name, note }, i) => (
          <li key={name} data-m data-layer className="sb-stack-layer" data-depth={i}>
            <strong className="text-[15px] font-semibold">{name}</strong>
            <span className="text-[13px] text-ink-2">{note}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export function DevelopersPage() {
  const root = useRef<HTMLDivElement>(null);
  usePageMotion(root, (el, q) => {
    const tl = heroIntro(q);
    tl.fromTo(q("[data-board]"), { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.45 }, 0.1)
      .fromTo(q("[data-char]"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, stagger: 0.02, ease: "none" }, 0.25)
      // The caret appears once the command has typed, so it never sits ahead of invisible text.
      .fromTo(q("[data-caret]"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, 0.25 + 0.02 * q("[data-char]").length)
      .fromTo(q("[data-code-line]"), { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.25, stagger: 0.05 }, 0.75)
      // The stack assembles from the ground up: Stellar, the pool, the SDK, your app.
      .fromTo(q("[data-layer]").reverse(), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.1 }, 0.2);
    playOnce("developers", tl);
    revealOnScroll(el);
    const caret = q("[data-caret]");
    // Blink only after the intro, so the loop never fights the caret's entrance.
    const blink = gsap.to(caret, { opacity: 0, duration: 0.5, ease: "steps(1)", repeat: -1, yoyo: true, delay: tl.duration() });
    return ambientLoop(blink, caret[0]);
  });

  return (
    <div ref={root}>
      <SiteShell current="developers">
        <PageHero
          kicker="StealthBridge for developers"
          lines={["Build private", "stablecoin payments."]}
          lead="Put private stablecoin payments on Stellar into your app with an open-source TypeScript SDK and REST API. Same code path as the StealthBridge app, Apache-2.0 licensed, on Stellar Testnet."
          actions={<>
            <a href="#quickstart" className="sb-btn sb-btn-primary sb-btn-lg">Quickstart <ArrowRight size={18} aria-hidden /></a>
            <a href={GITHUB_ORG} target="_blank" rel="noreferrer" className="sb-btn sb-btn-secondary sb-btn-lg"><Github size={18} aria-hidden /> GitHub</a>
          </>}
          visual={<CodeStack />}
        />

        <section className="sb-section pt-0" aria-labelledby="quickstart-title" id="quickstart">
          <div className="sb-container">
            <SectionHead id="quickstart-title" kicker="Quickstart" title="Install and validate in a minute." lead="Start with addresses and exact amounts. Private payments are in the same package, under @stealthbridge/sdk/private." />
            <div className="grid gap-4">
              <pre data-reveal className="sb-code"><code><span className="text-ink-3">$ </span>{SDK_INSTALL}</code></pre>
              <pre data-reveal className="sb-code"><code>{QUICKSTART}</code></pre>
              <p data-reveal className="flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
                <Link href="/docs#developers" className="sb-link min-h-11">Developer guides</Link>
                <a href={NPM_PACKAGE_URL} target="_blank" rel="noreferrer" className="sb-link"><Package size={15} aria-hidden /> @stealthbridge/sdk on npm <ArrowUpRight size={14} aria-hidden /></a>
                <a href={`${GITHUB_ORG}/stealthbridge-sdk`} target="_blank" rel="noreferrer" className="sb-link"><Github size={15} aria-hidden /> SDK source and docs <ArrowUpRight size={14} aria-hidden /></a>
              </p>
            </div>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="sdk-title">
          <div className="sb-container">
            <SectionHead id="sdk-title" kicker="The SDK" title="What it does." />
            <div className="grid gap-4 lg:grid-cols-2">
              <div data-reveal className="sb-panel grid content-start gap-4 !p-7">
                <div className="flex items-center justify-between gap-3"><h3 className="sb-h3 !text-[20px]">Addresses, amounts and accounts</h3><span className="sb-badge" data-tone="success">Published</span></div>
                <ul className="sb-check-list">{SDK_TODAY.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div data-reveal className="sb-panel grid content-start gap-4 !p-7">
                <div className="flex items-center justify-between gap-3"><h3 className="sb-h3 !text-[20px]">Private payments</h3><span className="sb-badge" data-tone="success">Published, Testnet only</span></div>
                <ul className="sb-check-list">{SDK_PRIVATE.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="flow-title">
          <div className="sb-container">
            <SectionHead id="flow-title" kicker="End to end" title="How one payment moves." lead="What runs where, and what each side can see." />
            <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-3" data-testid="payment-flow">
              {FLOW.map(({ where, title, by, text, seen }, i) => (
                <li key={title} data-reveal className="sb-panel grid content-start gap-3 !p-6">
                  <span><span className="sb-badge" data-tone={WHERE[where][1]}>{WHERE[where][0]}</span></span>
                  <h3 className="sb-h3 !text-[20px]">{i + 1}. {title}</h3>
                  <p className="m-0 text-[15px] text-ink-2">{text}</p>
                  <p className="m-0 text-[15px]">{seen}</p>
                  <p className="sb-mono m-0 break-words !text-[13px] text-ink-2">{by}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="api-title">
          <div className="sb-container">
            <SectionHead id="api-title" kicker="REST API and webhooks" title="Server-side, per workspace." lead="Create a business workspace, then issue API keys and register webhooks from its Developers page. Owners and admins only." />
            <div className="grid gap-4 md:grid-cols-2">
              <div data-reveal className="sb-panel grid content-start gap-3 !p-7">
                <KeyRound size={20} className="text-mint" aria-hidden />
                <h3 className="sb-h3 !text-[20px]">API keys</h3>
                <p className="text-[15px] text-ink-2">Test keys start with <code className="sb-mono">sb_test_</code>. The full key is shown once; StealthBridge keeps only a hash and a short prefix.</p>
              </div>
              <div data-reveal className="sb-panel grid content-start gap-3 !p-7">
                <Webhook size={20} className="text-mint" aria-hidden />
                <h3 className="sb-h3 !text-[20px]">Webhooks</h3>
                <p className="text-[15px] text-ink-2">Register an HTTPS endpoint and receive a signing secret, shown once. Events are delivered once private payouts go live.</p>
              </div>
            </div>
            <p data-reveal className="mt-6"><Link href="/app/business/new" className="sb-link">Create a business workspace <ArrowRight size={15} aria-hidden /></Link></p>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="oss-title">
          <div className="sb-container">
            <SectionHead id="oss-title" kicker="Open source" title="Four repositories. All public." lead="Read how money and data move before you integrate. Issues and pull requests are welcome." />
            <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
              {REPOS.map(({ name, what, licence }) => (
                <li key={name} data-reveal>
                  <a href={`${GITHUB_ORG}/${name}`} target="_blank" rel="noreferrer" className="sb-panel group flex items-center gap-4 !p-5 transition-colors hover:border-line-strong">
                    <span className="sb-row-icon"><Boxes size={18} aria-hidden /></span>
                    <span className="grid flex-1 gap-0.5">
                      <strong className="sb-mono !text-[14px] text-ink">{name}</strong>
                      <span className="text-[14px] text-ink-2">{what}</span>
                    </span>
                    <span className="sb-badge">{licence}</span>
                    <ArrowUpRight size={16} className="text-ink-2 group-hover:text-mint" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
            <p data-reveal className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
              <a href={ROADMAP_URL} target="_blank" rel="noreferrer" className="sb-link"><MapIcon size={15} aria-hidden /> Roadmap <ArrowUpRight size={14} aria-hidden /></a>
            </p>
          </div>
        </section>

        <Faq items={FAQ} />
        <ClosingCta kicker="Stellar Testnet" title={<>Test assets only.<br />Real code, in the open.</>} href="/app" label="Open the app" />
      </SiteShell>
    </div>
  );
}
