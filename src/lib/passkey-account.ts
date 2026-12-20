/**
 * The personal passkey account in the app: `@stealthbridge/sdk/passkey` on
 * Stellar Testnet. A passkey on this device is the payment key; the guardian
 * (the user's own Stellar wallet, or a separate recovery key) approves the
 * account once and is the only way to replace the passkey. The passkey can only add funds to the shielded
 * pools, up to a daily limit.
 *
 * Browser only. Keys, the passkey record and the shielded seed stay in this
 * browser (IndexedDB); this module keeps only two non-secret flags in
 * localStorage (which account mode this browser uses, and that the account
 * finished deploying). Nothing here invents an account, a balance or a
 * success: "deployed" is set only after the SDK read the account back from
 * Stellar.
 */
import type { PasskeyAccount, PasskeyAccountRecord, PasskeyBackupInput, RecoverySigner } from "@stealthbridge/sdk/passkey";
import { ACCOUNT_RELAY_URL, TESTNET_PASSPHRASE, TESTNET_RPC_URL, relayTokens, type StellarSigner } from "./private-payments";

export type AccountMode = "wallet" | "passkey";

type Sdk = typeof import("@stealthbridge/sdk/passkey");
const sdk = (): Promise<Sdk> => import("@stealthbridge/sdk/passkey");

/** Hooks for browser tests on a local server only (never honoured on a deployed host). */
export type PasskeyTestHooks = {
  /** Stands in for the on-chain deployment (the real SDK created the passkey). */
  deploy?: (record: PasskeyAccountRecord) => Promise<{ address: string; txHash: string | null; ledger: number | null }>;
};

declare global {
  interface Window { __stealthbridgePasskey?: PasskeyTestHooks }
}

const isLocalHost = () => typeof location !== "undefined" && (location.hostname === "127.0.0.1" || location.hostname === "localhost");
const hooks = (): PasskeyTestHooks | undefined => (isLocalHost() ? window.__stealthbridgePasskey : undefined);

/**
 * The one RP ID of every passkey: the SDK profile's value (owner decision D1,
 * kept in the SDK's PERSONAL_PASSKEY_TESTNET). Only a page served from `localhost` (a developer
 * machine or the browser tests) uses "localhost", because a browser accepts no
 * other RP ID there.
 */
export async function passkeyRpId(): Promise<string> {
  if (typeof location !== "undefined" && location.hostname === "localhost") return "localhost";
  return (await sdk()).PERSONAL_PASSKEY_TESTNET.webauthn.rpId;
}

// ------------------------------------------------------------------ flags

const modeKey = (guardian: string) => `sb:account-mode:${guardian}`;
const deployedKey = (account: string) => `sb:passkey-deployed:${account}`;
const CHANGED = "sb:account-mode-changed";

export function accountMode(guardian: string): AccountMode {
  // Signed in with the passkey: there is no wallet to pay with.
  if (signedInWithPasskey(guardian)) return "passkey";
  try { return localStorage.getItem(modeKey(guardian)) === "passkey" ? "passkey" : "wallet"; } catch { return "wallet"; }
}
export function setAccountMode(guardian: string, mode: AccountMode) {
  try { if (mode === "passkey") localStorage.setItem(modeKey(guardian), "passkey"); else localStorage.removeItem(modeKey(guardian)); } catch { /* private mode: wallet stays the default */ }
  window.dispatchEvent(new Event(CHANGED));
}
export function subscribeAccountMode(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(CHANGED, onChange); window.removeEventListener("storage", onChange); };
}
export function markDeployed(account: string) { try { localStorage.setItem(deployedKey(account), "1"); } catch { /* checked again next time */ } }
export function isDeployed(account: string): boolean { try { return localStorage.getItem(deployedKey(account)) === "1"; } catch { return false; } }

/**
 * Which passkey account a sign-in uses when the recovery key is not the
 * signed-in wallet. Kept only in this browser: nobody else is told that the
 * two belong together.
 */
const linkKey = (signedIn: string) => `sb:passkey-account:${signedIn}`;
const passkeySignInKey = (signedIn: string) => `sb:passkey-sign-in:${signedIn}`;
function link(signedIn: string, account: string) { try { localStorage.setItem(linkKey(signedIn), account); } catch { /* storage blocked: the account has to be opened again next time */ } }
function linked(signedIn: string): string | null { try { return localStorage.getItem(linkKey(signedIn)); } catch { return null; } }
/** Whether this sign-in came from the passkey (a user without a wallet), not from a wallet. */
export function signedInWithPasskey(signedIn: string): boolean { try { return localStorage.getItem(passkeySignInKey(signedIn)) === "1"; } catch { return false; } }

// ---------------------------------------------------------- recovery key

/** The recovery key while this page is open. Never stored: after a reload it is opened from its file again. */
let recovery: RecoverySigner | null = null;
export const currentRecoveryKey = () => recovery;
export const heldRecoveryKey = (guardian: string): RecoverySigner | null => (recovery?.address === guardian ? recovery : null);

/** Makes a separate recovery key. The caller must have the user save the file before going on. */
export async function newRecoveryKey(passphrase: string): Promise<{ address: string; file: Blob }> {
  const { signer, backup } = await (await sdk()).createRecoveryKey(passphrase);
  recovery = signer;
  return { address: signer.address, file: backup };
}

/** Opens a recovery key file for this page; with `expected`, only that key. */
export async function openRecoveryKey(file: Blob, passphrase: string, expected?: string): Promise<RecoverySigner> {
  const signer = await (await sdk()).openRecoveryKey(file, passphrase);
  if (expected && signer.address !== expected) throw Object.assign(new Error("This recovery key file is for another account."), { code: "INVALID_INPUT" });
  recovery = signer;
  return signer;
}

// --------------------------------------------------------------- accounts

/** The passkey account this browser holds for the signed-in address: the linked one, else the newest whose guardian it is. */
export async function findAccount(signedIn: string): Promise<PasskeyAccountRecord | null> {
  const list = (await (await sdk()).listPasskeyAccounts()).filter((r) => r.networkPassphrase === TESTNET_PASSPHRASE);
  const chosen = linked(signedIn);
  return list.find((r) => r.address === chosen) ??
    list.filter((r) => r.guardian === signedIn).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

type OldReplacement = { credentialId?: unknown; publicKey?: unknown };

/**
 * Before SDK 0.4.0 the app kept a replacement passkey itself, outside the
 * SDK's record. Move it into the record once (the SDK checks on Stellar that
 * it is the account's passkey), or deposits would ask for the old passkey.
 */
async function adoptOldReplacement(s: Sdk, record: PasskeyAccountRecord): Promise<PasskeyAccountRecord> {
  const key = `sb:passkey-rotated:${record.address}`;
  let old: OldReplacement | null = null;
  try { old = JSON.parse(localStorage.getItem(key) ?? "null") as OldReplacement | null; } catch { /* unreadable: nothing to move */ }
  if (!old || typeof old.credentialId !== "string" || typeof old.publicKey !== "string") return record;
  let current = record;
  if (!record.rotated) {
    const point = Uint8Array.from(old.publicKey.match(/../g) ?? [], (b) => parseInt(b, 16));
    current = await s.acceptRotatedPasskey(record, { newKeyData: new Uint8Array([...point, ...s.fromB64url(old.credentialId)]), rpc: s.stellarRpc(TESTNET_RPC_URL) });
  }
  localStorage.removeItem(key);
  return current;
}

/** Opens a stored account. The SDK checks on Stellar that its passkey is the current one before every signature. */
export async function openAccount(record: PasskeyAccountRecord): Promise<PasskeyAccount> {
  const s = await sdk();
  return s.openPasskeyAccount(await adoptOldReplacement(s, record), { rpc: s.stellarRpc(TESTNET_RPC_URL) });
}

export type Created = { record: PasskeyAccountRecord; backupRequired: boolean };

/** Step 1: the passkey prompt. Nothing goes on-chain. `signedIn`: who it is for, when someone is signed in. */
export async function createAccount(guardian: string, userName: string, signedIn?: string): Promise<Created> {
  const s = await sdk();
  const made = await s.createPasskeyAccount({ guardian, userName, rpId: await passkeyRpId() });
  if (signedIn) link(signedIn, made.record.address);
  return made;
}

/** The encrypted key backup as a file the user saves. */
export async function keyBackup(record: PasskeyAccountRecord, passphrase: string): Promise<Blob> {
  return (await sdk()).backupPasskeyKeys(record, passphrase);
}

/** Step 3: the guardian approves once, the relay pays the fee, and the SDK reads the account back from Stellar. */
export async function deployAccount(record: PasskeyAccountRecord, guardian: Pick<StellarSigner, "address" | "signAuthEntry">): Promise<void> {
  const s = await sdk();
  const deploy = async () => {
    const tokens = await relayTokens();
    // Before the wallet is asked, so a missing token doesn't waste an approval.
    await tokens.refill();
    if (heldRecoveryKey(record.guardian)) await s.activateRecoveryKey(record.guardian, { rpc: s.stellarRpc(TESTNET_RPC_URL) });
    return s.deployPasskeyAccount(record, { guardian, rpc: s.stellarRpc(TESTNET_RPC_URL), relay: s.accountRelay(ACCOUNT_RELAY_URL, { tokens }) });
  };
  const done = hooks()?.deploy ? await hooks()!.deploy!(record) : await deploy();
  if (done.address !== record.address) throw Object.assign(new Error("address"), { code: "ACCOUNT_MISMATCH" });
  markDeployed(record.address);
}

/**
 * New device: pick the passkey, read the account from Stellar. Holding the
 * account's current passkey is what makes it theirs; the recovery key may be
 * another one than the signed-in wallet. `backup` is needed when the passkey
 * can't recreate the private keys here (KEYS_MISSING); `account` when the
 * passkey doesn't name its account (ACCOUNT_NOT_FOUND).
 */
export async function restoreAccount(signedIn: string | null, o: { backup?: PasskeyBackupInput; account?: string } = {}): Promise<PasskeyAccountRecord> {
  const s = await sdk();
  const account = await s.restorePasskeyAccount({ rpc: s.stellarRpc(TESTNET_RPC_URL), rpId: await passkeyRpId(), ...o });
  markDeployed(account.address);
  if (signedIn) link(signedIn, account.address);
  return account.record;
}

/**
 * The address and signature this account signs in with (a key that does
 * nothing else). `prompt`: ask for the passkey first. After the server accepts
 * it, call `rememberPasskeySignIn`.
 */
export async function passkeySignInKeyOf(record: PasskeyAccountRecord, prompt: boolean) {
  return (await openAccount(record)).signInIdentity({ prompt });
}
export function rememberPasskeySignIn(signedIn: string, account: string) {
  link(signedIn, account);
  try { localStorage.setItem(passkeySignInKey(signedIn), "1"); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(CHANGED));
}
/** Accounts on this device whose recovery key isn't a wallet that signed in here, newest first. */
export async function passkeySignInAccount(): Promise<PasskeyAccountRecord | null> {
  let addresses: string[] = [];
  try { addresses = Object.keys(localStorage).filter((k) => k.startsWith("sb:passkey-sign-in:")).map((k) => localStorage.getItem(linkKey(k.slice("sb:passkey-sign-in:".length))) ?? ""); } catch { /* none */ }
  const list = await (await sdk()).listPasskeyAccounts();
  return list.filter((r) => addresses.includes(r.address)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/**
 * Recovery: a new passkey on this device, and the guardian (one approval, it
 * pays the network fee) replaces the old one on the account. The
 * private keys stay the same, but the new passkey can't recreate them, so the
 * caller makes the key backup first. Returns the updated record.
 */
export async function replacePasskey(record: PasskeyAccountRecord, guardian: RecoverySigner): Promise<PasskeyAccountRecord> {
  const s = await sdk();
  return (await s.replacePasskey(await adoptOldReplacement(s, record), { guardian, rpc: s.stellarRpc(TESTNET_RPC_URL) })).record;
}

/** Lost passkey and device: the recovery key and the key backup file (which names the account) put a new passkey on this device. */
export async function recoverAccount(guardian: RecoverySigner, backup: PasskeyBackupInput): Promise<PasskeyAccountRecord> {
  const s = await sdk();
  const profile = { ...s.PERSONAL_PASSKEY_TESTNET, webauthn: { ...s.PERSONAL_PASSKEY_TESTNET.webauthn, rpId: await passkeyRpId() } };
  const { record } = await s.replacePasskey({}, { guardian, backup, profile, rpc: s.stellarRpc(TESTNET_RPC_URL) });
  markDeployed(record.address);
  return record;
}

export { DAILY_LIMIT_TEXT, accountErrorMessage, passkeyErrorMessage } from "./passkey-errors";

/** Saves a backup (or any blob) through the browser's download. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
