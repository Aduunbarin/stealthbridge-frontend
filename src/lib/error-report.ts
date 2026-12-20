/**
 * Privacy-safe error reports for production problems (backend POST
 * /v1/client-errors). A report says WHICH failure happened and WHERE, never
 * what was in it:
 *  - the SDK error code, only if it is one we know; anything else is "UNKNOWN";
 *  - a fixed sentence per code. The error's own message is never read;
 *  - the route's path (no query, no hash, ids replaced);
 *  - SDK and app versions, and a coarse browser family.
 * Sent straight to the backend from the browser (its rate limit keys on the
 * caller), fire-and-forget, once per code per page load, and only from the
 * deployed site.
 */
import { API_BASE } from "./status.ts";

/** Codes the SDK can raise (`PrivateErrorCode`) and what we say about each. Messages are fixed and carry no data. */
const MESSAGES = {
  UNSUPPORTED_WALLET: "The connected wallet can't do a step this payment needs.",
  INSUFFICIENT_BALANCE: "The balance didn't cover the amount and fee.",
  POOL_REFUSED: "The private pool refused the transaction.",
  PROOF_FAILED: "Building the privacy proof failed on this device.",
  NETWORK: "Stellar Testnet didn't answer.",
  KEYS_MISSING: "The private balance wasn't unlocked on this device.",
  MAINNET_BLOCKED: "A non-Testnet network was refused.",
  HISTORY_UNAVAILABLE: "This device couldn't get the older pool history it needs.",
  HISTORY_MISMATCH: "The synced pool history didn't match what the pool published.",
  ARTIFACT_MISMATCH: "A private payment engine file wasn't the checked version, so it wasn't run.",
  POOL_CODE_MISMATCH: "The private pool on Stellar wasn't running the checked version.",
  RELAY_UNAVAILABLE: "The relay that hides the sender address wasn't available.",
  RELAY_REFUSED: "The relay that hides the sender address refused the transaction.",
  RELAY_RATE_LIMITED: "The relay that hides the sender address was busy or at its limit.",
  RELAY_TOKENS_EMPTY: "The device had no relay tokens left.",
  UNKNOWN: "A private payment step failed with an unrecognised error.",
} as const;
export type ReportCode = keyof typeof MESSAGES;

/** The user's own choices, not faults of the service: never reported. */
const NOT_REPORTED = new Set(["WALLET_REJECTED", "INVALID_INPUT"]);

export type ErrorReport = { code: ReportCode; message: string; route: string; sdkVersion: string; appVersion: string; userAgentFamily: string };

/** Letters-only path segments are kept (app/send, app/shield...); anything else (ids, addresses, hashes) becomes ":id". */
export function safeRoute(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? "";
  const parts = path.split("/").filter(Boolean).slice(0, 6).map((s) => (/^[a-z][a-z-]{0,30}$/.test(s) ? s : ":id"));
  return "/" + parts.join("/");
}

export function userAgentFamily(ua: string): string {
  if (/Edg(e|A|iOS)?\//.test(ua)) return "Edge";
  if (/Firefox\/|FxiOS\//.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

const SAFE_VERSION = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,23}$/;
const version = (v: string | undefined) => (v && SAFE_VERSION.test(v) ? v : "unknown");

/** Builds the report, or null when this failure isn't worth reporting. Reads only `error.code`. */
export function buildErrorReport(error: unknown, ctx: { pathname: string; userAgent: string; appVersion?: string; sdkVersion?: string }): ErrorReport | null {
  const raw = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  if (typeof raw === "string" && NOT_REPORTED.has(raw)) return null;
  const code: ReportCode = typeof raw === "string" && Object.hasOwn(MESSAGES, raw) ? (raw as ReportCode) : "UNKNOWN";
  return {
    code,
    message: MESSAGES[code],
    route: safeRoute(ctx.pathname),
    sdkVersion: version(ctx.sdkVersion),
    appVersion: version(ctx.appVersion),
    userAgentFamily: userAgentFamily(ctx.userAgent),
  };
}

declare global {
  interface Window {
    /** Browser tests on a local server only: turns reporting on so a mocked endpoint can be checked. */
    __stealthbridgeReportErrors?: boolean;
  }
}

const sent = new Set<string>();
const localHost = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost");

/** Only the deployed site reports; a local server only when a test turns it on. */
export function reportingEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localHost(location.hostname) ? window.__stealthbridgeReportErrors === true : true;
}

/** At most once per code per page load. Never throws, never waits. */
export function reportClientError(error: unknown): void {
  try {
    if (!reportingEnabled()) return;
    const report = buildErrorReport(error, {
      pathname: location.pathname, userAgent: navigator.userAgent,
      appVersion: process.env.NEXT_PUBLIC_APP_VERSION, sdkVersion: process.env.NEXT_PUBLIC_SDK_VERSION,
    });
    if (!report || sent.has(report.code)) return;
    sent.add(report.code);
    void fetch(`${API_BASE}/v1/client-errors`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report),
      keepalive: true, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    }).catch(() => undefined);
  } catch { /* reporting must never affect the app */ }
}
