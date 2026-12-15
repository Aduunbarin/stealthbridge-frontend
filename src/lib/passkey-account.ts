/**
 * The personal passkey account in the app: `@stealthbridge/sdk/passkey` on
 * Stellar Testnet. A passkey on this device is the payment key; the user's own
 * Stellar wallet (the guardian) deploys the account once and is the only way
 * to replace the passkey. The passkey can only add funds to the shielded
 * pools, up to a daily limit.
 *
 * Browser only. Keys, the passkey record and the shielded seed stay in this
 * browser (IndexedDB); this module keeps only two non-secret flags in
 * localStorage (which account mode this browser uses, and that the account
 * finished deploying). Nothing here invents an account, a balance or a
 * success: "deployed" is set only after the SDK read the account back from
 * Stellar.
 */
import type { PasskeyAccount, PasskeyAccountRecord } from "@stealthbridge/sdk/passkey";
import { ACCOUNT_RELAY_URL, TESTNET_PASSPHRASE, TESTNET_RPC_URL, type StellarSigner } from "./private-payments";

export type AccountMode = "wallet" | "passkey";

type Sdk = typeof import("@stealthbridge/sdk/passkey");
const sdk = (): Promise<Sdk> => import("@stealthbridge/sdk/passkey");

/** Hooks for browser tests on a local server only (never honoured on a deployed host). */
export type PasskeyTestHooks = {
  /** Stands in for the on-chain deployment (the real SDK created the passkey). */
  deploy?: (record: PasskeyAccountRecord) => Promise<{ address: string; txHash: string | null; ledger: number | null }>;
  /** Stands in for the new-device restore (needs Stellar RPC reads). */
  restore?: () => Promise<PasskeyAccount>;
  /** Stands in for the guardian's rotation transaction. */
  rotate?: (record: PasskeyAccountRecord, newKeyData: Uint8Array) => Promise<string>;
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
const rotatedKey = (account: string) => `sb:passkey-rotated:${account}`;
const CHANGED = "sb:account-mode-changed";

export function accountMode(guardian: string): AccountMode {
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

// --------------------------------------------------------------- accounts

/** The passkey account this browser holds for `guardian` (the signed-in wallet), newest first, or null. */
export async function findAccount(guardian: string): Promise<PasskeyAccountRecord | null> {
  const list = await (await sdk()).listPasskeyAccounts();
  return list.filter((r) => r.guardian === guardian && r.networkPassphrase === TESTNET_PASSPHRASE)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

type Rotated = { credentialId: string; publicKey: string };
function readRotated(account: string): Rotated | null {
  try {
    const v = JSON.parse(localStorage.getItem(rotatedKey(account)) ?? "null") as Partial<Rotated> | null;
    return v && typeof v.credentialId === "string" && typeof v.publicKey === "string" ? { credentialId: v.credentialId, publicKey: v.publicKey } : null;
  } catch { return null; }
}

const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));

/** Opens a stored account. After a guardian replacement, deposits are signed with the new passkey. */
export async function openAccount(record: PasskeyAccountRecord): Promise<PasskeyAccount> {
  const s = await sdk();
  const base = await s.openPasskeyAccount(record);
  const rotated = readRotated(record.address);
  if (!rotated) return base;
  const credentialId = s.fromB64url(rotated.credentialId);
  const keyData = new Uint8Array([...fromHex(rotated.publicKey), ...credentialId]);
  return {
    ...base,
    signAuthEntry: (entryXdr, o) => s.signPasskeyAuthEntry(entryXdr, {
      account: record.address, keyData, credentialId, profile: base.profile,
      assert: (challenge) => s.assertPasskey({ rpId: record.rpId, challenge, credentialId }),
    }, o),
  };
}

export type Created = { record: PasskeyAccountRecord; backupRequired: boolean };

/** Step 1: the passkey prompt. Nothing goes on-chain. */
export async function createAccount(guardian: string, userName: string): Promise<Created> {
  const s = await sdk();
  const made = await s.createPasskeyAccount({ guardian, userName, rpId: await passkeyRpId() });
  // createPasskeyAccount stores the record but doesn't list it; opening it (no prompt) does, so a closed tab can resume.
  await s.openPasskeyAccount(made.record);
  return made;
}

/** The encrypted key backup as a file the user saves. */
export async function keyBackup(record: PasskeyAccountRecord, passphrase: string): Promise<Blob> {
  return (await sdk()).backupPasskeyKeys(record, passphrase);
}

/** Step 3: the guardian wallet approves once, the relay pays the fee, and the SDK reads the account back from Stellar. */
export async function deployAccount(record: PasskeyAccountRecord, guardian: StellarSigner): Promise<void> {
  const s = await sdk();
  const done = hooks()?.deploy
    ? await hooks()!.deploy!(record)
    : await s.deployPasskeyAccount(record, { guardian, rpc: s.stellarRpc(TESTNET_RPC_URL), relay: s.accountRelay(ACCOUNT_RELAY_URL) });
  if (done.address !== record.address) throw Object.assign(new Error("address"), { code: "ACCOUNT_MISMATCH" });
  markDeployed(record.address);
}

/** New device: pick the passkey, read the account from Stellar. The account must belong to the signed-in wallet. */
export async function restoreAccount(guardian: string): Promise<PasskeyAccountRecord> {
  const s = await sdk();
  const account = hooks()?.restore
    ? await hooks()!.restore!()
    : await s.restorePasskeyAccount({ rpc: s.stellarRpc(TESTNET_RPC_URL), rpId: await passkeyRpId() });
  if (account.guardian !== guardian) throw Object.assign(new Error("guardian"), { code: "ACCOUNT_MISMATCH" });
  markDeployed(account.address);
  return account.record;
}

/**
 * Recovery: a new passkey on this device, and the guardian wallet (one
 * approval, it pays the network fee) replaces the old one on the account.
 * The caller makes the key backup first: the old passkey's keys go with it.
 */
export async function replacePasskey(record: PasskeyAccountRecord, guardian: StellarSigner): Promise<void> {
  const s = await sdk();
  const { StrKey } = await import("@stellar/stellar-sdk");
  // Same user-handle layout as the account's first passkey, so a new device can still find the guardian.
  const handle = new Uint8Array([1, ...StrKey.decodeEd25519PublicKey(record.guardian), ...crypto.getRandomValues(new Uint8Array(16))]);
  const created = await s.createPasskey({ rpId: record.rpId, userName: "StealthBridge account", userHandle: handle });
  created.prf?.fill(0);
  const newKeyData = new Uint8Array([...created.publicKey, ...created.credentialId]);
  if (hooks()?.rotate) await hooks()!.rotate!(record, newKeyData);
  else await s.rotatePasskey({ account: record.address, newKeyData, guardian, rpc: s.stellarRpc(TESTNET_RPC_URL), networkPassphrase: TESTNET_PASSPHRASE });
  try {
    localStorage.setItem(rotatedKey(record.address), JSON.stringify({ credentialId: s.b64url(created.credentialId), publicKey: Array.from(created.publicKey, (b) => b.toString(16).padStart(2, "0")).join("") }));
  } catch { /* the replacement is on Stellar; sign in again to continue */ }
}

export { DAILY_LIMIT_TEXT, accountErrorMessage, passkeyErrorMessage } from "./passkey-errors";

/** Saves a backup (or any blob) through the browser's download. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
