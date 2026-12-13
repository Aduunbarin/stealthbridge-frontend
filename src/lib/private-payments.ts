/**
 * The app's private payments client: `@stealthbridge/sdk/private` on Stellar
 * Testnet, signing with the wallet the user signed in with.
 *
 * - The pinned Stellar Private Payments client (stellar-private-payments
 *   0.5.0) is served from /spp/ (scripts/spp-assets.mjs) and loaded unbundled,
 *   so its WebAssembly and workers resolve next to it.
 * - Pools: upstream's EURC pool and StealthBridge's USDC pool (TESTNET_POOLS),
 *   in upstream's deployment manifest at the pinned commit plus our pool.
 * - Shielded keys, notes and receipts stay in this browser (IndexedDB); the
 *   server never sees them.
 * Nothing here simulates a payment, a balance or a receipt.
 */
import type {
  Balances, OperationOptions, PrivateErrorCode, ProgressEvent, Receipt, ShieldedAddress, StellarSigner,
  WalletCapabilities,
} from "@stealthbridge/sdk/private";
import upstreamDeployment from "@/lib/spp/deployments.testnet.json";

export type { Balances, OperationOptions, PrivateErrorCode, ProgressEvent, Receipt, ShieldedAddress, StellarSigner, WalletCapabilities };

/** Stablecoins offered for private payments. One pool per asset. */
export type PrivateAsset = "EURC" | "USDC";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const TESTNET_HORIZON_URL = "https://horizon-testnet.stellar.org";
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
/**
 * History service (upstream SPP bootnode) for pool history older than the
 * RPC's ~7-day window. Set at build time; unset means RPC only, and a device
 * that needs older history gets HISTORY_UNAVAILABLE. See stealthbridge-backend/indexer.
 */
export const BOOTNODE_URL = process.env.NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL?.trim() || undefined;
/** The hidden-sender relay (BFF route for the backend's /v1/relay/private). */
export const RELAY_URL = "/api/relay/private";
/** Where scripts/spp-assets.mjs puts the upstream client. */
export const SPP_BASE = "/spp/";

type Sdk = typeof import("@stealthbridge/sdk/private");
export type AppPrivateClient = ReturnType<Sdk["createPrivateClient"]>;

declare global {
  interface Window {
    /** Browser tests on a local server only: a stand-in client (see tests/browser/private-payments.spec.ts). */
    __stealthbridgePrivateClient?: AppPrivateClient;
  }
}

const localTestHost = () => typeof location !== "undefined" && (location.hostname === "127.0.0.1" || location.hostname === "localhost");

/** Only the plain pools (no global view key): their circuits are the ones served. */
export function appDeployment(sdk: Pick<Sdk, "withStealthBridgePools" | "TESTNET_POOLS">) {
  const withOurs = sdk.withStealthBridgePools(upstreamDeployment as Parameters<Sdk["withStealthBridgePools"]>[0]);
  const wanted = new Set(Object.values(sdk.TESTNET_POOLS));
  return { ...withOurs, pools: withOurs.pools.filter((p) => wanted.has(p.poolContractId)) };
}

let clientPromise: Promise<AppPrivateClient> | null = null;

/** The client for this browser tab, created on first use. Browser only. */
export function privateClient(): Promise<AppPrivateClient> {
  if (typeof window === "undefined") return Promise.reject(new Error("Private payments run in the browser."));
  if (localTestHost() && window.__stealthbridgePrivateClient) return Promise.resolve(window.__stealthbridgePrivateClient);
  clientPromise ??= (async () => {
    const sdk = await import("@stealthbridge/sdk/private");
    const circuitLock = await (await fetch(`${SPP_BASE}dist/circuits/circuits.json`)).json() as Record<string, unknown>;
    const upstreamUrl = `${SPP_BASE}js/index.js`;
    return sdk.createPrivateClient({
      network: "testnet",
      rpcUrl: TESTNET_RPC_URL,
      horizonUrl: TESTNET_HORIZON_URL,
      networkPassphrase: TESTNET_PASSPHRASE,
      deployment: appDeployment(sdk),
      pools: { EURC: sdk.TESTNET_POOLS.EURC, USDC: sdk.TESTNET_POOLS.USDC },
      circuitsBaseUrl: new URL(`${SPP_BASE}dist/circuits/`, location.href).href,
      circuitLock,
      ...(BOOTNODE_URL ? { bootnodeUrl: BOOTNODE_URL } : {}),
      relayUrl: RELAY_URL,
      loadUpstream: () => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ upstreamUrl),
    });
  })();
  clientPromise.catch(() => { clientPromise = null; });
  return clientPromise;
}

/** Plain-language message for a failed private operation. Codes come from the SDK. */
export function privateErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code as PrivateErrorCode | undefined;
  const message = (e as { message?: string })?.message;
  switch (code) {
    case "WALLET_REJECTED": return "You declined in your wallet. Nothing was sent.";
    case "UNSUPPORTED_WALLET": return "This wallet can't do that step. Try another Stellar wallet.";
    case "INSUFFICIENT_BALANCE": return "Your balance isn't enough for this amount and the pool fee.";
    case "POOL_REFUSED": return "The shielded pool refused the transaction. Nothing was sent.";
    case "PROOF_FAILED": return message && /30 seconds/.test(message) ? message : "Building the privacy proof failed on this device. Nothing was sent.";
    case "NETWORK": return "Stellar Testnet didn't answer. Check your connection and try again.";
    case "KEYS_MISSING": return "Unlock your private balance first.";
    case "INVALID_INPUT": return message ?? "Check the details and try again.";
    case "MAINNET_BLOCKED": return "Private payments run on Stellar Testnet only.";
    case "RELAY_UNAVAILABLE": return "The relay that hides your address isn't available right now. Nothing was sent.";
    case "RELAY_REFUSED": return "The relay that hides your address refused this payment. Nothing was sent.";
    case "RELAY_RATE_LIMITED": return "The relay that hides your address is busy or at its limit. Nothing was sent. Try again later.";
    case "HISTORY_MISMATCH": return "The payment history this device received doesn't match what the private pool published on Stellar, so we've paused your private balance and payments here. Nothing was sent, and your funds in the pool are unaffected. Try again later.";
    case "HISTORY_UNAVAILABLE": return "This device needs older payment history to catch up, and the history service isn't available right now. Nothing was sent. Try again later.";
    default: return "Something went wrong. Nothing was sent.";
  }
}

/** One line for each honest progress stage; proving shows elapsed time, never a percentage. */
export function progressLabel(e: ProgressEvent | null): string {
  if (!e) return "";
  switch (e.stage) {
    case "preparing": return "Preparing…";
    case "loading-circuits": return "Loading the privacy circuits…";
    case "proving": return `Building the privacy proof on this device… ${Math.round(e.elapsedMs / 1000)} s`;
    case "awaiting-signature": return "Approve in your wallet";
    case "submitting": return "Submitting to Stellar Testnet…";
    case "awaiting-confirmation": return "Waiting for Stellar to confirm…";
    case "confirmed": return "Confirmed on Stellar Testnet";
  }
}
