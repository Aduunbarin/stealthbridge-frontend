import { validClassicRecipientPresence } from "./classic-recipient-presence.ts";
import { parseStellarAddress } from "./stellar-address.ts";

/**
 * Whether a payable address exists on Stellar Testnet, from the public
 * presence endpoints. Existence only: it never proves who owns the address or
 * which assets it accepts.
 */
export type RecipientCheck = "found" | "missing" | "unavailable" | "unsupported";

/** Only plain Stellar accounts (G…) can be paid. */
export function payableAddressKind(address: string): "classic" | null {
  return parseStellarAddress(address)?.kind === "classic" ? "classic" : null;
}

export async function checkRecipient(address: string, signal?: AbortSignal): Promise<RecipientCheck> {
  if (!payableAddressKind(address)) return "unsupported";
  try {
    const res = await fetch("/api/public/classic-recipient/" + address, {
      method: "GET", cache: "no-store", credentials: "omit", signal: signal ?? AbortSignal.timeout(9500),
    });
    if (!res.ok) return "unavailable";
    const data: unknown = await res.json();
    if (!validClassicRecipientPresence(data, address)) return "unavailable";
    return data.classic_account_found ? "found" : "missing";
  } catch {
    return "unavailable";
  }
}
