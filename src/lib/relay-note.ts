/**
 * The one statement about what our relay learns, used wherever it submits a
 * transaction: Settings, /privacy, Send, Move to public, relayed receipts and
 * passkey accounts (deployment and adding funds). It must be true of all of
 * them: the relay gets an anonymous token instead of the session (SDK and
 * backend PRIVACY-MODEL.md), but it does see the transaction, which can itself
 * name an account (a withdrawal's destination, a passkey account's deposit).
 */
export const RELAY_NOTE = "The StealthBridge relay isn't told who you are: your device gives it an anonymous, single-use token instead of your sign-in. It can see the transaction as Stellar shows it, when it was sent, and your device's IP address. It never sees your keys or private amounts.";
