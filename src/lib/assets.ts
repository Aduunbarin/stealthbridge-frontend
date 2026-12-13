import type { PrivateAsset } from "@/lib/private-payments";
import { EURC_ISSUER } from "@/lib/horizon";

/** Testnet USDC (Circle). Same issuer as in contracts' privacy-dependency-lock. */
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

/** Stablecoins offered for private payments, in display order. Both have a Testnet pool. */
export const PRIVATE_ASSETS: readonly PrivateAsset[] = ["EURC", "USDC"];

const ISSUERS: Record<string, string> = { EURC: EURC_ISSUER, USDC: USDC_ISSUER };

/** EURC and USDC (by issuer, so a lookalike code never ranks first), then XLM, then the rest alphabetically. */
export function balanceRank(code: string, issuer: string | null): number {
  const stable = PRIVATE_ASSETS.findIndex((a) => a === code && ISSUERS[a] === issuer);
  if (stable >= 0) return stable;
  return code === "XLM" && issuer === null ? PRIVATE_ASSETS.length : PRIVATE_ASSETS.length + 1;
}

export function sortBalances<T extends { code: string; issuer: string | null }>(balances: readonly T[]): T[] {
  return [...balances].sort((a, b) => balanceRank(a.code, a.issuer) - balanceRank(b.code, b.issuer) || a.code.localeCompare(b.code));
}
