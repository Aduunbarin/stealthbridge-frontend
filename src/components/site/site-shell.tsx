"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Github, Menu, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { GITHUB_ORG, NPM_PACKAGE_URL, ROADMAP_URL, SECURITY_REPORT_URL } from "@/lib/site-links";

export type SitePage = "home" | "send" | "business" | "developers" | "privacy" | "status" | "docs" | "login";

const NAV: { href: string; label: string; page: SitePage }[] = [
  { href: "/send", label: "Personal", page: "send" },
  { href: "/business", label: "Business", page: "business" },
  { href: "/developers", label: "Developers", page: "developers" },
  { href: "/privacy", label: "Privacy", page: "privacy" },
];

export function SiteHeader({ current }: { current: SitePage }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sb-site-header">
      <div className="sb-container-hero flex h-20 items-center gap-8 md:h-24">
        <Brand />
        <nav aria-label="Main navigation" className="sb-site-nav mx-auto hidden items-center gap-8 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={current === n.page ? "page" : undefined} className="flex min-h-11 items-center">
              {n.label}
            </Link>
          ))}
          <a href={GITHUB_ORG} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1.5">
            <Github size={16} aria-hidden /> GitHub <span className="sb-sr-only">(opens in a new tab)</span>
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-3 lg:ml-0">
          <span className="sb-chip hidden xl:inline-flex">
            <span className="sb-dot" aria-hidden /> Stellar Testnet
          </span>
          {current !== "login" ? (
            <Link href="/app" className="sb-btn sb-btn-primary sb-btn-sm hidden sm:inline-flex">
              Open the app <ArrowUpRight size={16} aria-hidden />
            </Link>
          ) : null}
          <button
            ref={toggle}
            type="button"
            className="sb-icon-btn lg:hidden"
            aria-controls="site-menu"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="site-menu" aria-label="Main navigation" className="sb-site-menu lg:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={current === n.page ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
          <a href={GITHUB_ORG} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={16} aria-hidden />
          </a>
          {current !== "login" ? (
            <Link href="/app" className="sb-btn sb-btn-primary sb-btn-block mt-3" onClick={() => setOpen(false)}>
              Open the app <ArrowUpRight size={16} aria-hidden />
            </Link>
          ) : null}
        </nav>
      ) : null}
    </header>
  );
}

const FOOTER_EXTERNAL = [
  { href: GITHUB_ORG, label: "GitHub" },
  { href: ROADMAP_URL, label: "Roadmap" },
  { href: NPM_PACKAGE_URL, label: "npm package" },
  { href: SECURITY_REPORT_URL, label: "Report a security issue" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="sb-container-hero grid gap-10 py-14 md:grid-cols-[1.2fr_1fr_1fr]">
        <div className="grid content-start gap-3">
          <Brand />
          <p className="max-w-[40ch] text-sm text-ink-2">Private stablecoin payments on Stellar, built in the open.</p>
          <p className="flex items-center gap-2 text-sm font-medium text-public">
            <span className="sb-dot !bg-public !shadow-none" aria-hidden /> Testnet only, no real money.
          </p>
        </div>
        <nav aria-label="Product" className="grid content-start gap-1 text-[15px] text-ink-2">
          <span className="mb-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-3">Product</span>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="flex min-h-11 items-center hover:text-ink">{n.label}</Link>
          ))}
          <Link href="/status" className="flex min-h-11 items-center hover:text-ink">Status</Link>
          <Link href="/login" className="flex min-h-11 items-center hover:text-ink">Sign in</Link>
        </nav>
        <nav aria-label="Open source" className="grid content-start gap-1 text-[15px] text-ink-2">
          <span className="mb-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-3">Open source</span>
          {FOOTER_EXTERNAL.map((n) => (
            <a key={n.href} href={n.href} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1.5 hover:text-ink">
              {n.label} <ArrowUpRight size={14} aria-hidden />
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/** Public page frame: atmosphere, grain, header and footer. */
export function SiteShell({ current, children }: { current: SitePage; children: ReactNode }) {
  return (
    <div className="sb-atmosphere min-h-screen overflow-x-clip text-ink">
      <div className="sb-grain" aria-hidden />
      <SiteHeader current={current} />
      <main id="main-content">{children}</main>
      <SiteFooter />
    </div>
  );
}
