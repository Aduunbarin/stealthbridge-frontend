import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string; dependencies: Record<string, string> };

/**
 * Pages that build privacy proofs get their own cross-origin isolated agent
 * (Document-Isolation-Policy), which lets the prover use threads. Not
 * COOP/COEP: those break popup wallets (Albedo, xBull web) and WalletConnect's
 * iframe. Browsers without the header (Safari, Firefox) prove on one thread.
 * Same value as PROVER_ISOLATION_HEADERS in @stealthbridge/sdk/private
 * (checked by tests/private-payments.test.mjs).
 */
const PROVER_ISOLATION = [{ key: "Document-Isolation-Policy", value: "isolate-and-credentialless" }];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Versions sent with privacy-safe error reports (src/lib/error-report.ts).
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version, NEXT_PUBLIC_SDK_VERSION: pkg.dependencies["@stealthbridge/sdk"] },
  async redirects() {
    return [{ source: "/platform", destination: "/developers", permanent: true }];
  },
  async headers() {
    return [
      { source: "/app/:path*", headers: PROVER_ISOLATION },
      { source: "/app", headers: PROVER_ISOLATION },
      // The upstream client's WebAssembly and workers never change for a pinned version.
      { source: "/spp/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  },
};
export default nextConfig;
