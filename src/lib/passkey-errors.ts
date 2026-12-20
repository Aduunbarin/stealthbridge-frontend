/**
 * Plain-language text for the passkey flows. Pure (no browser or SDK code) so
 * node tests can check every failure code's wording.
 */

/** What the passkey may add to the shielded pool per day, per asset (the account's on-chain limit). */
export const DAILY_LIMIT_TEXT = "100 EURC and 100 USDC a day";

/** Plain-language text for the passkey failure codes (codes come from the SDK). */
export function passkeyErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string })?.code;
  const message = (e as { message?: string })?.message ?? "";
  if (/SESSION_REQUIRED/.test(message)) return "Your sign-in ended before this finished. Sign in again; your passkey is saved on this device and nothing was created.";
  switch (code) {
    case "PASSKEY_UNAVAILABLE": return "Your passkey couldn't be used here. This browser or device may not support passkeys, or the passkey didn't confirm it was you. Nothing was sent. You can use a Stellar wallet instead.";
    case "PASSKEY_REJECTED": return "The passkey prompt was closed or declined. Nothing was created or sent. Try again when you're ready.";
    case "BACKUP_REQUIRED": return "Save the encrypted backup of your private keys first. Without it, losing this device would lose your private balance.";
    case "ACCOUNT_MISMATCH": return "This passkey doesn't match the account, or the account is not on Testnet. Nothing was sent. If you replaced your passkey, use the new one, or sign in with the recovery wallet that created the account.";
    default: return null;
  }
}

/** Plain-language text for a failure while creating, restoring or replacing a passkey account (the account relay, not the hidden-sender relay). */
export function accountErrorMessage(e: unknown, context: "create" | "restore" | "replace" = "create"): string {
  const known = passkeyErrorMessage(e);
  if (known) return known;
  const code = (e as { code?: unknown })?.code;
  const noun = context === "replace" ? "Your passkey wasn't replaced." : context === "restore" ? "Nothing was changed." : "Nothing was created.";
  switch (code) {
    case "RELAY_UNAVAILABLE": return `The StealthBridge service that pays the network fee isn't available right now. ${noun} Try again in a few minutes.`;
    case "RELAY_REFUSED": return `StealthBridge refused to sponsor this transaction. ${noun}`;
    case "RELAY_RATE_LIMITED": return `StealthBridge's fee service is busy or at its limit. ${noun} Try again later.`;
    case "RELAY_TOKENS_EMPTY": return `This device has no relay tokens ready. ${noun} Try again in a minute.`;
    case "KEYS_MISSING": return context === "restore"
      ? "This passkey can't recreate your private keys on this device. Open the account with your backup file instead. Nothing was changed."
      : `This device doesn't have this account's private keys. ${noun} Open the account with your backup file first.`;
    case "ACCOUNT_NOT_FOUND": return "We couldn't find an account for this passkey on Stellar. If it replaced an earlier passkey, enter the account's address and your backup file. Nothing was changed.";
    case "INVALID_INPUT": return (e as { message?: string }).message || `Check the details and try again. ${noun}`;
    case "NETWORK": return `Stellar Testnet didn't answer. ${noun}`;
    case "UNSUPPORTED_WALLET": return `Your wallet can't approve this step (it needs to sign an authorisation). ${noun} Try another Stellar wallet as your recovery wallet.`;
    default: break;
  }
  // The wallet kit's own rejections have numeric codes or no code at all.
  if (typeof code === "number" || /reject|declin|denied|cancel|closed/i.test((e as { message?: string })?.message ?? "")) return `Your wallet declined or couldn't approve this step. ${noun}`;
  return `Something went wrong. ${noun}`;
}

