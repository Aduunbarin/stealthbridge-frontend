/**
 * The app's private payments client: `@stealthbridge/sdk/private` on Stellar
 * Testnet, signing with the wallet the user signed in with.
 *
 * - The pinned Stellar Private Payments client (stellar-private-payments
 *   0.5.0) is served from /spp/ (scripts/spp-assets.mjs). The SDK checks every
 *   file of it against its pinned hashes before anything runs.
 * - Pools: upstream's EURC pool and StealthBridge's USDC pool (TESTNET_POOLS),
 *   in upstream's deployment manifest at the pinned commit plus our pool.
 * - Shielded keys, notes and receipts stay in this browser (IndexedDB); the
 *   server never sees them.
 * Nothing here simulates a payment, a balance or a receipt.
 */
import type {
  Balances, MoveProgressEvent, MoveReceipt, OperationOptions, PrivateErrorCode, ProgressEvent, Receipt, ShieldedAddress, StellarSigner,
  RelayTokens, WalletCapabilities,
} from "@stealthbridge/sdk/private";
import upstreamDeployment from "@/lib/spp/deployments.testnet.json";
import previousDeploymentFile from "@/lib/spp/previous-deployment.testnet.json";
import { API_BASE } from "@/lib/status";
import { previousDeploymentFrom, type PreviousDeploymentFile } from "@/lib/previous-deployment";

export type { Balances, MoveProgressEvent, MoveReceipt, OperationOptions, PrivateErrorCode, ProgressEvent, Receipt, ShieldedAddress, StellarSigner, WalletCapabilities };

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
/** The hidden-sender relay, on the backend's own origin: the session cookie never goes there. */
export const RELAY_URL = `${API_BASE}/v1/relay/private`;
/** The account relay, also without the session: pays the fee of a passkey account's deployment and deposits. */
export const ACCOUNT_RELAY_URL = `${API_BASE}/v1/account/smart-accounts/oz/relay`;
/** Where scripts/spp-assets.mjs puts the upstream client. */
export const SPP_BASE = "/spp/";
/**
 * The previous pool deployment after an upstream redeploy, or null (today:
 * none, so nothing changes). See src/lib/previous-deployment.ts.
 */
export const PREVIOUS_DEPLOYMENT = previousDeploymentFrom(previousDeploymentFile as PreviousDeploymentFile | null);
/**
 * Storage label of the current deployment. Unset until the first redeploy:
 * then set it to a new label (e.g. "deployment-<commit>") and keep it, so the
 * previous deployment keeps the history this browser already synced in the
 * default storage. The SDK refuses a previous deployment sharing the label.
 */
export const CURRENT_STORAGE_DIRECTORY: string | undefined = undefined;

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

let warmPromise: Promise<void> | null = null;

/** Engine files arriving now, so a retry after one failed joins the others instead of downloading them again. */
const arriving = new Map<string, Promise<{ status: number; body: ArrayBuffer }>>();
function engineFile(url: string, init?: RequestInit) {
  const key = `${init?.cache ?? "default"} ${url}`;
  let file = arriving.get(key);
  if (!file) {
    file = fetch(url, init).then(async (res) => ({ status: res.status, body: await res.arrayBuffer() })).finally(() => arriving.delete(key));
    arriving.set(key, file);
  }
  return file;
}

/**
 * Download the private payment engine before the wallet is asked for anything,
 * reporting files done of those that needed downloading. The SDK checks every
 * file against the hashes pinned in it (ARTIFACT_MISMATCH otherwise) and keeps
 * the checked copies in this browser, so a later visit downloads nothing. The
 * client then starts its workers from those copies: on a slow connection
 * upstream's fixed 15 s worker start otherwise runs out while downloading
 * (owner report 2026-12-15). Nothing is run here. Retries on the next call if
 * it fails.
 */
export function warmPrivateEngine(onProgress?: (done: number, total: number) => void): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  warmPromise ??= (async () => {
    const { loadVerifiedUpstream } = await import("@stealthbridge/sdk/private");
    let done = 0, total = 0;
    await loadVerifiedUpstream({
      baseUrl: SPP_BASE,
      fetch: async (input, init) => {
        onProgress?.(done, ++total);
        const { status, body } = await engineFile(String(input), init);
        onProgress?.(++done, total);
        return new Response(body, { status });
      },
      importModule: async () => ({ default: async () => {} }),
      objectUrl: () => "blob:unused",
    });
  })();
  warmPromise.catch(() => { warmPromise = null; });
  return warmPromise;
}

let tokens: Promise<RelayTokens> | null = null;

/** This browser's anonymous relay tokens: signed for the session by /api/relay/tokens, spent without it. */
export function relayTokens(): Promise<RelayTokens> {
  tokens ??= import("@stealthbridge/sdk/private").then((sdk) =>
    sdk.createRelayTokens({ keyUrl: `${API_BASE}/v1/relay/tokens/key`, issueUrl: "/api/relay/tokens" }));
  tokens.catch(() => { tokens = null; });
  return tokens;
}

/**
 * Gets relay tokens in the background when this device runs low. Called when
 * the private balance is opened, not around a payment: a token fetched just
 * before it is spent is easier to connect to the sign-in. A failure is not
 * shown; a payment that then has no token says so.
 */
export async function topUpRelayTokens(): Promise<void> {
  if (localTestHost() && window.__stealthbridgePrivateClient) return;
  await relayTokens().then((t) => t.refill()).catch(() => undefined);
}

let clientPromise: Promise<AppPrivateClient> | null = null;

/** The client for this browser tab, created on first use. Browser only. */
export function privateClient(): Promise<AppPrivateClient> {
  if (typeof window === "undefined") return Promise.reject(new Error("Private payments run in the browser."));
  if (localTestHost() && window.__stealthbridgePrivateClient) return Promise.resolve(window.__stealthbridgePrivateClient);
  clientPromise ??= (async () => {
    const sdk = await import("@stealthbridge/sdk/private");
    const prev = PREVIOUS_DEPLOYMENT?.config;
    const previousDeployment = prev ? {
      ...prev,
      ...(prev.circuitsBaseUrl ? {
        circuitsBaseUrl: new URL(prev.circuitsBaseUrl, location.href).href,
        circuitLock: await (await fetch(`${prev.circuitsBaseUrl}circuits.json`)).json() as Record<string, unknown>,
      } : {}),
    } : undefined;
    return sdk.createPrivateClient({
      network: "testnet",
      rpcUrl: TESTNET_RPC_URL,
      horizonUrl: TESTNET_HORIZON_URL,
      networkPassphrase: TESTNET_PASSPHRASE,
      deployment: appDeployment(sdk),
      pools: { EURC: sdk.TESTNET_POOLS.EURC, USDC: sdk.TESTNET_POOLS.USDC },
      // Every file of the upstream client is checked against the SDK's pinned hashes before it runs.
      upstreamBaseUrl: SPP_BASE,
      ...(BOOTNODE_URL ? { bootnodeUrl: BOOTNODE_URL } : {}),
      relayTokens: await relayTokens(),
      relayUrl: RELAY_URL,
      accountRelayUrl: ACCOUNT_RELAY_URL,
      ...(CURRENT_STORAGE_DIRECTORY ? { storageDirectory: CURRENT_STORAGE_DIRECTORY } : {}),
      ...(previousDeployment ? { previousDeployment } : {}),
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
    // Business payouts and the treasury: the SDK says what happened in plain words.
    case "SERVICE": case "PAYOUT_NOT_PAYABLE": case "PAYOUT_UNCERTAIN": case "ALREADY_DONE": case "NOT_A_SIGNER": case "APPROVALS_MISSING": case "PROPOSAL_EXPIRED":
      return message ?? "That didn't work. Refresh and try again.";
    case "MAINNET_BLOCKED": return "Private payments run on Stellar Testnet only.";
    case "RELAY_UNAVAILABLE": return "The relay that hides your address isn't available right now. Nothing was sent.";
    case "RELAY_REFUSED": return "The relay that hides your address refused this payment. Nothing was sent.";
    case "RELAY_RATE_LIMITED": return "The relay that hides your address is busy or at its limit. Nothing was sent. Try again later.";
    case "RELAY_TOKENS_EMPTY": return "This device has no relay tokens ready, and the relay needs one to hide your address. Nothing was sent. We're getting more: try again in a minute.";
    case "HISTORY_MISMATCH": return "The payment history this device received doesn't match what the private pool published on Stellar, so we've paused your private balance and payments here. Nothing was sent, and your funds in the pool are unaffected. Try again later.";
    case "HISTORY_UNAVAILABLE": return "This device needs older payment history to catch up, and the history service isn't available right now. Nothing was sent. Try again later.";
    case "ARTIFACT_MISMATCH": return "The private payment engine this page received isn't the version we checked, so it wasn't started. Nothing was signed or sent. Reload the page. If this happens again, don't pay from this device or network for now.";
    case "POOL_CODE_MISMATCH": return "The private pool on Stellar isn't running the version we checked, so private payments are stopped here. Nothing was sent. Try again later.";
    case "PASSKEY_UNAVAILABLE": return "Your passkey couldn't be used here. This browser or device may not support passkeys, or the passkey didn't confirm it was you. Nothing was sent. You can use a Stellar wallet instead.";
    case "PASSKEY_REJECTED": return "The passkey prompt was closed or declined. Nothing was sent. Try again when you're ready.";
    case "BACKUP_REQUIRED": return "Save the encrypted backup of your private keys first. Without it, losing this device would lose your private balance.";
    case "ACCOUNT_MISMATCH": return "This passkey doesn't match your account. Nothing was sent. If you replaced your passkey, use the new one, or sign in with the recovery wallet that created the account.";
    case "NO_PREVIOUS_DEPLOYMENT": return "There's no previous pool to move funds from. Nothing was moved.";
    case "MOVE_INCOMPLETE": return "Your funds left the previous pool, but adding them to the updated pool didn't complete. Nothing was lost: they are in your public balance, or in your private balance if Stellar confirms the deposit late. Check your balances before trying again.";
    default:
      // Upstream's fixed worker timeouts carry no code (e.g. storage open: "operation timed out after 15000 ms").
      if (message && /timed out/i.test(message)) return "Your connection was too slow for the private payment engine to start in time. Nothing was sent. Try again: the files already downloaded are kept, so the next try is faster.";
      return "Something went wrong. Nothing was sent.";
  }
}

/** Progress of a move between pools: which of the two public steps, then the stage. */
export function moveProgressLabel(e: MoveProgressEvent | null): string {
  if (!e) return "";
  return `${e.step === "withdraw" ? "Step 1 of 2, out of the previous pool" : "Step 2 of 2, into the updated pool"}: ${progressLabel(e)}`;
}

/** One line for each honest progress stage; proving shows elapsed time, never a percentage. */
export function progressLabel(e: ProgressEvent | null, mode: "wallet" | "passkey" = "wallet"): string {
  if (!e) return "";
  switch (e.stage) {
    case "preparing": return "Preparing…";
    case "loading-circuits": return "Loading the privacy circuits…";
    case "proving": return `Building the privacy proof on this device… ${Math.round(e.elapsedMs / 1000)} s`;
    case "awaiting-signature": return mode === "passkey" ? "Approve with your passkey" : "Approve in your wallet";
    case "submitting": return "Submitting to Stellar Testnet…";
    case "awaiting-confirmation": return "Waiting for Stellar to confirm…";
    case "confirmed": return "Confirmed on Stellar Testnet";
  }
}
