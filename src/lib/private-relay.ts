/**
 * Request bodies for the hidden-sender relay BFF route, rebuilt from
 * validated fields only. Returns null for anything else.
 */
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const G = /^G[A-Z2-7]{55}$/;

export function relayBody(action: "lease" | "sign" | "release", input: unknown): string | null {
  const o = (input && typeof input === "object" && !Array.isArray(input) ? input : null) as Record<string, unknown> | null;
  if (!o) return null;
  const str = (k: string, max: number, re?: RegExp) =>
    typeof o[k] === "string" && (o[k] as string).length > 0 && (o[k] as string).length <= max && (!re || re.test(o[k] as string)) ? (o[k] as string) : null;
  if (action === "lease") return Object.keys(o).length === 0 ? "{}" : null;
  const channel = str("channel", 56, G);
  const leaseToken = str("leaseToken", 128, /^[A-Za-z0-9-]+$/);
  if (!channel || !leaseToken) return null;
  if (action === "release") return Object.keys(o).length === 2 ? JSON.stringify({ channel, leaseToken }) : null;
  const idempotencyKey = str("idempotencyKey", 64, /^[0-9a-f]{64}$/);
  const transaction = str("transaction", 120_000, B64);
  if (!idempotencyKey || !transaction || Object.keys(o).length !== 4) return null;
  return JSON.stringify({ channel, leaseToken, idempotencyKey, transaction });
}
