/**
 * Whether a browser that has never used private payments can catch up on
 * pool history right now. The private client rebuilds history from Stellar
 * RPC `getEvents`, and the public RPC keeps about 7 days. When the oldest
 * pool is older than that and no history service (bootnode) is configured,
 * a new device can't sync: say so on the first screen instead of failing at
 * Unlock or mid-payment.
 */
import upstreamDeployment from "@/lib/spp/deployments.testnet.json";
import { BOOTNODE_URL, TESTNET_RPC_URL } from "@/lib/private-payments";

export type HistoryStatus =
  | { state: "ok" }
  /** New devices can't catch up; `usedHere` = this browser already holds private-payment data. */
  | { state: "paused-for-new-devices"; usedHere: boolean }
  /** The RPC didn't answer: say nothing rather than guess. */
  | { state: "unknown" };

/** StealthBridge's own USDC pool, added to upstream's manifest by the SDK (contracts lock `stealthbridgePools`). */
const OWN_POOL_LEDGERS = [6092041];

/** The oldest ledger whose events a device must read: the earliest pool deployment. */
export function earliestHistoryLedger(): number {
  const ledgers = [...upstreamDeployment.pools.map((p) => p.deploymentLedger), ...OWN_POOL_LEDGERS];
  return Math.min(...ledgers);
}

/** Pure decision, exported for tests. */
export function decideHistoryStatus(input: { bootnodeConfigured: boolean; oldestRpcLedger: number | null; earliest: number; usedHere: boolean }): HistoryStatus {
  if (input.bootnodeConfigured) return { state: "ok" };
  if (input.oldestRpcLedger === null) return { state: "unknown" };
  return input.oldestRpcLedger > input.earliest ? { state: "paused-for-new-devices", usedHere: input.usedHere } : { state: "ok" };
}

/** The SDK keeps keys and its database key in this IndexedDB database (IndexedDbKeyStore). */
export const PRIVATE_DB_NAME = "stealthbridge-private";

async function usedInThisBrowser(): Promise<boolean> {
  try {
    if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return false;
    return (await indexedDB.databases()).some((d) => d.name === PRIVATE_DB_NAME);
  } catch { return false; }
}

async function oldestRpcLedger(signal?: AbortSignal): Promise<number | null> {
  try {
    const res = await fetch(TESTNET_RPC_URL, {
      method: "POST", headers: { "content-type": "application/json" }, signal: signal ?? AbortSignal.timeout(8000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
    });
    if (!res.ok) return null;
    const n = ((await res.json()) as { result?: { oldestLedger?: unknown } }).result?.oldestLedger;
    return typeof n === "number" && Number.isFinite(n) ? n : null;
  } catch { return null; }
}

export async function readHistoryStatus(signal?: AbortSignal): Promise<HistoryStatus> {
  if (BOOTNODE_URL) return { state: "ok" };
  const [oldest, usedHere] = await Promise.all([oldestRpcLedger(signal), usedInThisBrowser()]);
  return decideHistoryStatus({ bootnodeConfigured: false, oldestRpcLedger: oldest, earliest: earliestHistoryLedger(), usedHere });
}
