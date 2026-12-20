import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { sppAssetPolicy } from "./src/lib/csp";

const version = (file: string) => (JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")) as { version: string }).version;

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
  env: { NEXT_PUBLIC_APP_VERSION: version("./package.json"), NEXT_PUBLIC_SDK_VERSION: version("./node_modules/@stealthbridge/sdk/package.json") },
  async redirects() {
    return [{ source: "/platform", destination: "/developers", permanent: true }];
  },
  async headers() {
    return [
      { source: "/app/:path*", headers: PROVER_ISOLATION },
      { source: "/app", headers: PROVER_ISOLATION },
      // The upstream client's WebAssembly and workers never change for a pinned version.
      // Pages get their Content-Security-Policy (with a nonce) from src/proxy.ts; these files get a tighter one of their own.
      { source: "/spp/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }, { key: "Content-Security-Policy", value: sppAssetPolicy(process.env.NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL?.trim() || undefined) }] },
    ];
  },
};
export default nextConfig;
