/**
 * The business treasury in the app: `@stealthbridge/sdk/treasury` on Stellar
 * Testnet. Approvals travel between members as text; no server collects them.
 * The only thing kept here is which treasury this browser opened (public).
 */
import type { TreasuryApprover, TreasuryState } from "@stealthbridge/sdk/treasury";
import { TESTNET_PASSPHRASE, TESTNET_RPC_URL } from "@/lib/private-payments";
import { findAccount } from "@/lib/passkey-account";
import { walletSigner } from "@/lib/stellar-wallets";

type Sdk = typeof import("@stealthbridge/sdk/treasury");
declare global {
  interface Window { /** Browser tests on a local server only: a stand-in treasury. */ __stealthbridgeTreasury?: Sdk }
}
const local = () => location.hostname === "127.0.0.1" || location.hostname === "localhost";

export async function treasurySdk() {
  if (local() && window.__stealthbridgeTreasury) return { sdk: window.__stealthbridgeTreasury, rpc: (async () => { throw new Error("no network in tests"); }) as never };
  const [sdk, { stellarRpc }] = await Promise.all([import("@stealthbridge/sdk/treasury"), import("@stealthbridge/sdk/passkey")]);
  return { sdk, rpc: stellarRpc(TESTNET_RPC_URL) };
}

const KEY = (org: string) => `sb:treasury:${org}`;
export const savedTreasury = (org: string) => { try { return localStorage.getItem(KEY(org)); } catch { return null; } };
export function saveTreasury(org: string, address: string | null) {
  try { if (address) localStorage.setItem(KEY(org), address); else localStorage.removeItem(KEY(org)); } catch { /* asked again next time */ }
}

/** This person as a signer of the treasury: their signed-in wallet, or the passkey of the account in this browser. Null when they are neither. */
export async function treasuryMember(state: TreasuryState, role: "approver" | "admin", address: string): Promise<TreasuryApprover | null> {
  const signers = (role === "admin" ? state.admins : state.approvers).signers;
  if (signers.some((s) => s.kind === "wallet" && s.address === address)) return { kind: "wallet", signer: walletSigner(address).signer };
  const record = await findAccount(address).catch(() => null);
  if (!record || record.networkPassphrase !== TESTNET_PASSPHRASE) return null;
  const { assertPasskey, fromB64url } = await import("@stealthbridge/sdk/passkey");
  const id = fromB64url(record.credentialId);
  const keyData = new Uint8Array([...(record.publicKey.match(/../g) ?? []).map((b) => parseInt(b, 16)), ...id]);
  const mine = signers.some((s) => s.kind === "passkey" && s.keyData.length === keyData.length && s.keyData.every((b, i) => b === keyData[i]));
  return mine ? { kind: "passkey", keyData, assert: (challenge) => assertPasskey({ rpId: record.rpId, challenge, credentialId: id }) } : null;
}
