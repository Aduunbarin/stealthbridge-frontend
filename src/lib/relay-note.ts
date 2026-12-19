/**
 * The one sentence about what our relay learns, used wherever it submits a
 * transaction: Settings, /privacy, Send, Move to public, relayed receipts and
 * passkey accounts (deployment and adding funds). Verified against the
 * backend: the relay stores a day-keyed hash of the session with each
 * transaction it signs. It sees whatever the transaction shows publicly (a
 * withdrawal's destination and amount), so don't claim it sees no amounts.
 * Change it only when unlinkable relay access (backend#63) is live.
 */
export const RELAY_NOTE = "The StealthBridge relay can see which signed-in session submitted the transaction; Stellar doesn't show your address as the one that submitted it. The relay never sees your keys or private amounts.";
