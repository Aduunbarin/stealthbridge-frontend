/**
 * Content-Security-Policy for every page (set per request in src/proxy.ts,
 * with a fresh nonce) and for the upstream client's files under /spp/.
 *
 * Scripts: only this origin, the request's nonce (Next.js's inline scripts,
 * the motion flag in the root layout), Blob URLs (upstream's worker loaders,
 * and the SDK's verified loader, which runs the upstream client from Blob URLs
 * of bytes it has checked) and WebAssembly compilation ('wasm-unsafe-eval').
 * Never 'unsafe-inline' or 'unsafe-eval' for scripts (development adds
 * 'unsafe-eval' for React's dev tooling only).
 *
 * Connections are what the app and the wallets it offers actually use: this
 * origin, the StealthBridge API (status, error reports, the history service),
 * Stellar Testnet RPC and Horizon. Wallet extensions talk through their own
 * content scripts; popup wallets (xBull web, Albedo, Scopuly) open windows,
 * which CSP doesn't govern; Albedo's implicit mode uses an iframe on
 * albedo.link. Wallet icons come from the hosts in IMG_HOSTS (Stellar Wallets
 * Kit 2.8.0 modules the app loads, src/lib/stellar-wallets.ts).
 */
export const API_ORIGIN = "https://stealthbridge-backend.vercel.app";
/** RPC, Horizon, and Friendbot, which creates a recovery key's account on Testnet. */
export const STELLAR_ORIGINS = ["https://soroban-testnet.stellar.org", "https://horizon-testnet.stellar.org", "https://friendbot.stellar.org"] as const;
/** Wallet icons used by the Stellar Wallets Kit modules in src/lib/stellar-wallets.ts. */
export const IMG_HOSTS = ["https://stellar.creit.tech", "https://uni.onekey-asset.com", "https://scopuly.com"] as const;
/** Albedo's implicit-mode iframe (@albedo-link/intent). */
export const FRAME_HOSTS = ["https://albedo.link"] as const;

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).origin; } catch { return null; }
}

export interface CspOptions {
  nonce: string;
  dev?: boolean;
  /** NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL: its origin is allowed to connect. */
  bootnodeUrl?: string | undefined;
}

/** Where pages and the upstream client's workers may connect. */
export function connectSources(bootnodeUrl?: string, dev = false): string {
  const connect = new Set(["'self'", "blob:", API_ORIGIN, ...STELLAR_ORIGINS]);
  const boot = origin(bootnodeUrl);
  if (boot) connect.add(boot);
  if (dev) connect.add("ws:");
  return [...connect].join(" ");
}

/** The page policy. */
export function contentSecurityPolicy({ nonce, dev = false, bootnodeUrl }: CspOptions): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' blob: 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    // React style props and the wallet kit's injected styles; styles can't run code.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${IMG_HOSTS.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${connectSources(bootnodeUrl, dev)}`,
    "worker-src 'self' blob:",
    `frame-src ${FRAME_HOSTS.join(" ")}`,
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * The policy for the upstream client's own files (/spp/). A worker started
 * straight from one of these URLs runs under this header, not the page's: it
 * may load this origin's scripts and WebAssembly, and connect where pages may
 * (circuits from this origin; the client's WebAssembly, linked into every
 * worker, reads Stellar RPC and the history service). Workers started from
 * Blob URLs, as the SDK's verified loader and upstream's thread pool do,
 * inherit their creator's policy.
 */
export function sppAssetPolicy(bootnodeUrl?: string): string {
  return [
    "default-src 'none'",
    "script-src 'self' blob: 'wasm-unsafe-eval'",
    `connect-src ${connectSources(bootnodeUrl)}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
  ].join("; ");
}
