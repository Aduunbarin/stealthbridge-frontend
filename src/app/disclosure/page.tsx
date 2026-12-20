import type { Metadata } from "next";
import { DisclosureViewer } from "@/components/site/disclosure-viewer";
import { SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = { title: "Open a payments file — StealthBridge", description: "Read the payments a business chose to show you.", robots: { index: false, follow: false } };

/** For auditors: no account needed, nothing uploaded. */
export default function DisclosurePage() {
  return (
    <SiteShell current="login">
      <div className="sb-container grid max-w-[760px] gap-8 py-16">
        <header className="grid gap-3">
          <span className="sb-kicker">For auditors</span>
          <h1 className="sb-h1">Open a payments file</h1>
          <p className="m-0 text-[17px] text-ink-2">A business that pays with StealthBridge can give you a file with the payments it wants you to see. You see those payments and nothing else.</p>
        </header>
        <DisclosureViewer />
      </div>
    </SiteShell>
  );
}
