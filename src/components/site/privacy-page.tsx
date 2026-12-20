"use client";
import Link from "next/link";
import { useRef } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ArrowUpRight, EyeOff, Landmark, Send, Users } from "lucide-react";
import { SiteShell } from "@/components/site/site-shell";
import { ClosingCta, Faq, PageHero, SectionHead } from "@/components/site/parts";
import { RELAY_NOTE } from "@/lib/relay-note";
import { DURATION, EASE, heroIntro, playOnce, revealOnScroll, usePageMotion } from "@/lib/motion";

type Cell = { text: string; hidden?: boolean };
const LEDGER: { type: string; from: Cell; to: Cell; amount: Cell }[] = [
  { type: "Deposit", from: { text: "GBXQ…4KJM" }, to: { text: "Private pool" }, amount: { text: "250.00 EURC" } },
  { type: "Private payment", from: { text: "GBXQ…4KJM" }, to: { text: "GDZA…7QPW", hidden: true }, amount: { text: "120.00 EURC", hidden: true } },
  { type: "Withdraw", from: { text: "Private pool" }, to: { text: "GDZA…7QPW" }, amount: { text: "120.00 EURC" } },
];

const STEPS: { Icon: typeof Send; title: string; body: string; note?: string }[] = [
  { Icon: ArrowDownToLine, title: "Deposit: public", body: "Moving EURC or USDC into the pool is an ordinary Stellar transaction. Anyone can see your account and the amount." },
  { Icon: EyeOff, title: "Inside the pool: hidden", body: "A private payment records a proof and some scrambled data. It doesn't show who receives it or how much." },
  { Icon: ArrowUpFromLine, title: "Withdraw: public", body: "Taking money out to a Stellar address shows that address and the amount." },
  { Icon: Send, title: "Who submitted it: a shared relay address, if you choose", body: "The address that submits a private payment to Stellar is visible. With Hide my address (on by default for sending and moving to public), a shared StealthBridge relay address submits it and pays the fee. Adding funds always shows your own address or your passkey account's.", note: RELAY_NOTE },
];

const STRONGER = [
  { title: "More people in the pool", body: "Your payment hides among everyone else's. With few users, there is little to hide among." },
  { title: "Keep funds shielded", body: "Leave money in the pool and pay from it, instead of depositing right before each payment." },
  { title: "Don't withdraw what you just deposited", body: "Taking out the same amount soon after putting it in makes the two easy to link." },
];

const FAQ = [
  ["Is this real money?", "No. Everything runs on Stellar Testnet with test assets. The pool is an unaudited developer preview, so real money stays off until it is audited."],
  ["Can StealthBridge see my private payments?", "No. Your private keys, notes and proofs stay on your device. Our servers keep your profile, saved recipients and business records, not your payments."],
  ["Which stablecoins are private?", "EURC and USDC, each in its own private pool on Stellar Testnet. Privacy grows with the number of people using a pool."],
  ["Can a payment be shown to an auditor?", "Yes, by you: a receipt for a specific payment can be shared and checked against the ledger. Nothing else in your history is revealed."],
] as const;

function LedgerCell({ cell }: { cell: Cell }) {
  if (!cell.hidden) return <span className="sb-mono">{cell.text}</span>;
  return (
    <span className="sb-redacted">
      <span className="sb-mono" aria-hidden>{cell.text}</span>
      <span className="sb-redact-bar" data-m data-redact aria-hidden />
      <span className="sb-sr-only">Hidden</span>
    </span>
  );
}

function LedgerTable() {
  return (
    <figure className="relative m-0 w-full">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[84%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[22px]" style={{ background: "radial-gradient(circle, #18565a77 0%, #17686e25 40%, transparent 70%)" }} />
      <div data-m data-board className="sb-glass relative z-10 overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div className="grid gap-1">
            <span className="text-[12px] font-medium text-ink-3">Example: what anyone can read on Stellar</span>
            <strong className="font-display text-lg font-semibold tracking-[-0.02em]">The public ledger</strong>
          </div>
          <span className="sb-badge" data-tone="private"><span className="sb-dot" aria-hidden /> Testnet</span>
        </div>
        <div className="overflow-x-auto">
          <table className="sb-ledger">
            <caption className="sb-sr-only">Example ledger: a deposit and a withdrawal are public; the private payment hides its recipient and amount.</caption>
            <thead><tr><th scope="col">Type</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Amount</th></tr></thead>
            <tbody>
              {LEDGER.map((row) => (
                <tr key={row.type} data-m data-row>
                  <th scope="row">{row.type}</th>
                  <td><LedgerCell cell={row.from} /></td>
                  <td><LedgerCell cell={row.to} /></td>
                  <td><LedgerCell cell={row.amount} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex items-center gap-2 border-t border-line px-6 py-4 text-[13px] text-ink-2">
          <EyeOff size={14} className="text-mint" aria-hidden /> Hidden fields are known only to the sender and the recipient.
        </p>
      </div>
    </figure>
  );
}

export function PrivacyPage() {
  const root = useRef<HTMLDivElement>(null);
  usePageMotion(root, (el, q) => {
    const tl = heroIntro(q);
    tl.fromTo(q("[data-board]"), { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: DURATION.element }, 0.1);
    q("[data-row]").forEach((row, i) => {
      const at = 0.35 + i * 0.22;
      tl.fromTo(row, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.3 }, at);
      const bars = row.querySelectorAll("[data-redact]");
      if (bars.length) tl.fromTo(bars, { autoAlpha: 1, scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: EASE.draw, stagger: 0.06 }, at + 0.25);
    });
    playOnce("privacy", tl);
    revealOnScroll(el);
  });

  return (
    <div ref={root}>
      <SiteShell current="privacy">
        <PageHero
          kicker="Privacy model"
          lines={["What the ledger sees.", "And what it doesn't."]}
          lead="Stellar is a public ledger. StealthBridge uses a shielded pool and zero-knowledge proofs to hide who you pay and how much. Here is exactly what stays hidden and what stays public."
          actions={<>
            <Link href="/app" className="sb-btn sb-btn-primary sb-btn-lg">Open the app <ArrowUpRight size={18} aria-hidden /></Link>
            <a href="#steps" className="sb-btn sb-btn-secondary sb-btn-lg">Step by step <ArrowRight size={18} aria-hidden /></a>
          </>}
          visual={<LedgerTable />}
        />

        <section className="sb-section pt-0" aria-labelledby="steps-title" id="steps">
          <div className="sb-container">
            <SectionHead id="steps-title" kicker="Step by step" title={<>Private inside the pool.<br />Public at the edges.</>} />
            <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
              {STEPS.map(({ Icon, title, body, note }) => (
                <li key={title} data-reveal className="sb-panel grid content-start gap-3 !p-7">
                  <Icon size={20} className="text-mint" aria-hidden />
                  <h3 className="sb-h3 !text-[20px]">{title}</h3>
                  <p className="text-[15px] text-ink-2">{body}</p>
                  {note ? <p className="text-[15px] text-ink-2" data-testid="relay-note">{note}</p> : null}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sb-paper sb-section" aria-labelledby="zk-title">
          <div className="sb-container grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div data-reveal className="grid gap-4">
              <span className="sb-kicker">Zero-knowledge proofs <span className="sb-kicker-rule" aria-hidden /></span>
              <h2 id="zk-title" className="sb-h2 text-paper-ink">Proof without the details.</h2>
            </div>
            <div data-reveal className="grid gap-4 text-[18px] leading-relaxed">
              <p>Your browser builds a proof that the payment is valid: you own the money you are spending, and nothing is created out of thin air.</p>
              <p>Stellar checks the proof and accepts the payment without learning who receives it or how much it is.</p>
              <p>Only the sender and the recipient can read those details, using keys that never leave their devices.</p>
            </div>
          </div>
        </section>

        <section className="sb-section" aria-labelledby="stronger-title">
          <div className="sb-container">
            <SectionHead id="stronger-title" kicker="Stronger privacy" title="What makes it stronger." lead="Privacy comes from blending in. These habits make your payments harder to link." />
            <div className="grid gap-4 md:grid-cols-3">
              {STRONGER.map(({ title, body }) => (
                <article key={title} data-reveal className="sb-panel grid content-start gap-3 !p-7">
                  <Users size={20} className="text-mint" aria-hidden />
                  <h3 className="sb-h3 !text-[20px]">{title}</h3>
                  <p className="text-[15px] text-ink-2">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="sb-section pt-0" aria-labelledby="who-title">
          <div className="sb-container grid gap-4 lg:grid-cols-2">
            <div data-reveal className="sb-panel grid content-start gap-4 !p-8">
              <h2 id="who-title" className="sb-h3">Who builds what</h2>
              <p className="text-[15px] text-ink-2">The shielded pool is <a className="font-semibold text-mint hover:underline" href="https://github.com/NethermindEth/stellar-private-payments" target="_blank" rel="noreferrer">Stellar Private Payments</a>, built by Nethermind. It is an unaudited developer preview that runs on Stellar Testnet only. StealthBridge builds the app, the SDK and the business tools on top of it, and writes no cryptography of its own.</p>
            </div>
            <div data-reveal className="sb-panel grid content-start gap-4 !p-8">
              <div className="flex items-center justify-between gap-3"><h2 className="sb-h3">What cash-out partners see</h2><Landmark size={22} className="text-public" aria-hidden /></div>
              <p className="text-[15px] text-ink-2">When cash-out to local currency arrives, it will go through regulated Stellar partners. They verify identity, so they see who is cashing out and how much. StealthBridge gives you privacy from the public, not from regulated partners.</p>
            </div>
          </div>
        </section>

        <Faq items={FAQ} />
        <div className="sb-container">
              <Link href="/docs#privacy" className="sb-link min-h-11">Read the payment guides</Link>
        </div>
        <ClosingCta kicker="Stellar Testnet" title={<>Privacy you can check.<br />On a ledger anyone can read.</>} href="/app" label="Open the app" />
      </SiteShell>
    </div>
  );
}
