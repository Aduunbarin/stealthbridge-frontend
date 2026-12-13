"use client";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight, ArrowUpRight, Eye, EyeOff, Globe2, Landmark, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/site-shell";
import { ClosingCta, Faq, PageHero, SectionHead } from "@/components/site/parts";
import { ambientLoop, DURATION, gsap, heroIntro, playOnce, revealOnScroll, usePageMotion } from "@/lib/motion";

const STEPS = [
  { title: "Add funds privately", body: "Move EURC or USDC from your Stellar wallet into the shielded pool. This step is public: the ledger shows your account and the amount.", tone: "public" },
  { title: "Send to their private address", body: "Your browser proves the payment is valid. The ledger records a pool transaction, not who it went to or how much.", tone: "private" },
  { title: "They withdraw", body: "Your recipient takes the money out to their own Stellar address whenever they choose. Withdrawals are public too.", tone: "public" },
] as const;

const RECIPIENT_SEES = ["The amount and the stablecoin", "That it arrived in their private balance", "A receipt on their device of what was private and what was public"];
const PUBLIC_SEES = ["That a private payment was made, and when (with Hide my address on, a shared relay address appears instead of yours)", "Your deposit into the pool and its amount", "Their withdrawal and its amount, if they withdraw"];
const PUBLIC_DOESNT = ["Who you paid", "How much you sent them"];

const WALLETS = ["Varial (formerly Freighter)", "xBull", "LOBSTR", "Albedo", "Hana", "Rabet", "Klever", "Bitget", "OneKey and D'CENT hardware wallets"];

const FAQ = [
  ["Is this real money?", "No. StealthBridge runs on Stellar Testnet with test assets. The shielded pool it uses is an unaudited developer preview, so real money stays off until it is audited."],
  ["Which stablecoins can I send privately?", "EURC and USDC. Each has its own private pool on Stellar Testnet, so a payment stays in the asset you chose."],
  ["Does my recipient need StealthBridge?", "They need a Stellar wallet and private keys for receiving, which the app creates on their device from their wallet. Then they can see the payment and withdraw it."],
  ["Is the whole journey private?", "No. Adding funds and withdrawing are public Stellar transactions. Inside the pool, who you paid and how much stay hidden. With few people using the pool, timing and amounts can still link a deposit to a withdrawal."],
  ["Can my family get cash in local currency?", "Not yet. Cash-out through regulated Stellar partners is coming next. Those partners verify identity, so they will see who is cashing out and how much."],
] as const;

/** Orbit composition: rings around a glass tile with a globe; two chips say what stays hidden. Illustration only. */
function OrbitVisual() {
  return (
    <figure className="sb-orbit" aria-label="Illustration: a payment crosses borders with the recipient and amount hidden">
      <div className="sb-orbit-halo" data-m data-orbit-halo aria-hidden />
      <div className="sb-orbit-ring sb-orbit-ring-outer" data-m data-ring="outer" aria-hidden />
      <div className="sb-orbit-ring sb-orbit-ring-inner" data-m data-ring="inner" aria-hidden />
      <div className="sb-orbit-track" data-orbit-track aria-hidden><span className="sb-orbit-point" /></div>
      <div className="sb-orbit-tile" data-m data-tile aria-hidden><Globe2 strokeWidth={1.2} /></div>
      <span className="sb-orbit-chip sb-orbit-chip-1" data-m data-chip><EyeOff size={15} aria-hidden /> Recipient hidden</span>
      <span className="sb-orbit-chip sb-orbit-chip-2" data-m data-chip><EyeOff size={15} aria-hidden /> Amount hidden</span>
    </figure>
  );
}

export function SendPage() {
  const root = useRef<HTMLDivElement>(null);
  usePageMotion(root, (el, q) => {
    const tl = heroIntro(q);
    tl.fromTo(q("[data-orbit-halo]"), { autoAlpha: 0 }, { autoAlpha: 1, duration: DURATION.section }, 0)
      .fromTo(q('[data-ring="outer"]'), { autoAlpha: 0, rotation: -70, scaleY: 0.77 }, { autoAlpha: 1, rotation: -20, scaleY: 0.77, duration: 0.9 }, 0.1)
      .fromTo(q('[data-ring="inner"]'), { autoAlpha: 0, rotation: 40 }, { autoAlpha: 1, rotation: 0, duration: 0.8 }, 0.15)
      .fromTo(q("[data-tile]"), { autoAlpha: 0, scale: 0.9, rotation: -30 }, { autoAlpha: 1, scale: 1, rotation: -13, duration: 0.8 }, 0.2)
      .fromTo(q("[data-chip]"), { autoAlpha: 0, scale: 0.85, y: 8 }, { autoAlpha: 1, scale: 1, y: 0, duration: DURATION.element, ease: "back.out(1.8)", stagger: 0.12 }, 0.75);
    playOnce("send", tl);
    revealOnScroll(el);
    const track = q("[data-orbit-track]");
    return ambientLoop(gsap.to(track, { rotation: "+=360", duration: 60, ease: "none", repeat: -1 }), track[0]);
  });

  return (
    <div ref={root}>
      <SiteShell current="send">
        <PageHero
          kicker="StealthBridge Send"
          lines={["Close to home.", "Across borders."]}
          lead="Send stablecoins to family abroad without the public ledger showing who you paid or how much, from the wallet you already have. EURC and USDC each have a private pool on Stellar Testnet."
          actions={<>
            <Link href="/app" className="sb-btn sb-btn-primary sb-btn-lg">Open the app <ArrowUpRight size={18} aria-hidden /></Link>
            <Link href="/privacy" className="sb-btn sb-btn-secondary sb-btn-lg">What the ledger sees <ArrowRight size={18} aria-hidden /></Link>
          </>}
          visual={<OrbitVisual />}
        />

        <section className="sb-section pt-0" aria-labelledby="steps-title">
          <div className="sb-container">
            <SectionHead id="steps-title" kicker="How it works" title={<>Three steps.<br />One private payment.</>} lead="Money goes into a shielded pool on Stellar, moves privately inside it, and comes out at your recipient's address." />
            <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
              {STEPS.map(({ title, body, tone }, i) => (
                <li key={title} data-reveal className="sb-panel grid content-start gap-4 !p-7">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[32px] font-semibold leading-none tracking-[-0.03em] text-mint">0{i + 1}</span>
                    <span className="sb-badge" data-tone={tone}>{tone === "private" ? "Hidden" : "Public"}</span>
                  </div>
                  <h3 className="sb-h3 !text-[21px]">{title}</h3>
                  <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="sees-title">
          <div className="sb-container">
            <SectionHead id="sees-title" kicker="Who sees what" title={<>Your recipient sees the payment.<br />The public doesn&apos;t.</>} />
            <div className="grid gap-4 lg:grid-cols-2">
              <div data-reveal className="sb-panel grid content-start gap-4 !p-7">
                <h3 className="sb-h3 flex items-center gap-3 !text-[20px]"><EyeOff size={18} className="text-mint" aria-hidden /> What your recipient sees</h3>
                <ul className="sb-check-list">{RECIPIENT_SEES.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div data-reveal className="sb-panel grid content-start gap-4 !p-7">
                <h3 className="sb-h3 flex items-center gap-3 !text-[20px]"><Eye size={18} className="text-public" aria-hidden /> What anyone on Stellar sees</h3>
                <ul className="sb-check-list" data-tone="public">{PUBLIC_SEES.map((x) => <li key={x}>{x}</li>)}</ul>
                <p className="text-[15px] text-ink-2">Not visible to them: {PUBLIC_DOESNT.join(" or ").toLowerCase()}.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="wallets-title">
          <div className="sb-container">
            <SectionHead id="wallets-title" kicker="Wallets" title="Use the wallet you already have." lead="Connect through Stellar Wallets Kit. Wallets that can sign a message create your private keys from it; for the others the app keeps a private key on your device and tells you so." />
            <ul data-reveal className="m-0 flex list-none flex-wrap gap-3 p-0">
              {WALLETS.map((w) => (
                <li key={w} className="flex min-h-12 items-center gap-2.5 rounded-full border border-line bg-surface px-5 text-[15px] font-medium">
                  <Wallet size={16} className="text-mint" aria-hidden /> {w}
                </li>
              ))}
            </ul>
            <p data-reveal className="mt-5 text-[15px] text-ink-2">Ledger, Trezor and WalletConnect mobile wallets are coming next.</p>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="cashout-title">
          <div className="sb-container">
            <div data-reveal className="sb-panel grid gap-6 !p-8 md:grid-cols-[auto_1fr_auto] md:items-center md:!p-10">
              <span className="sb-row-icon !size-14"><Landmark size={24} aria-hidden /></span>
              <div className="grid gap-2">
                <h2 id="cashout-title" className="sb-h3">Cash out to local currency</h2>
                <p className="text-[15px] text-ink-2">Withdraw to a regulated Stellar partner and receive local currency. Partners verify identity, so they see who cashes out and how much.</p>
              </div>
              <span className="sb-badge self-start md:self-center" data-tone="pending">Coming next</span>
            </div>
          </div>
        </section>

        <Faq items={FAQ} />
        <ClosingCta kicker="StealthBridge Send" title={<>Distance should feel smaller.<br />Not more public.</>} href="/app" label="Open the app" />
      </SiteShell>
    </div>
  );
}
