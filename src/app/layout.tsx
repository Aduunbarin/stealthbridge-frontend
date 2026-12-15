import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SITE_ORIGIN } from "./site-metadata";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  alternates: { canonical: "/" },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/brand/stealthbridge-symbol.svg" },
  title: { default: "StealthBridge | Private stablecoin payments on Stellar", template: "%s | StealthBridge" },
  description: "Move value, not exposure. Private cross-border stablecoin payments on Stellar: send stablecoins without the public ledger showing who paid whom or how much. EURC and USDC. Live on Stellar Testnet.",
  robots: { index: true, follow: true },
  openGraph: {
    title: "StealthBridge — Move value. Not exposure.",
    description: "Private cross-border stablecoin payments on Stellar. Live on Stellar Testnet.",
    type: "website",
    url: "/",
  },
};

// Self-hosted through next/font with size-adjusted fallbacks, so fonts cause no layout shift.
const display = Inter_Tight({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-inter-tight", display: "swap" });
const sans = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains-mono", display: "swap" });

export const viewport: Viewport = { themeColor: "#031419", colorScheme: "dark" };

// Runs before first paint: marks motion-capable browsers so the hero intro can
// start from its first frame. Without JavaScript or with reduced motion, the
// page renders in its final state.
const MOTION_FLAG = `try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("js-motion")}catch(e){}`;

// The per-request nonce from src/proxy.ts (Content-Security-Policy). Reading
// it renders every page per request, which a nonce needs.
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: MOTION_FLAG }} />
      </head>
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
