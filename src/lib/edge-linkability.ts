/** Local-only heuristic for linkability between two public pool edges. */
export const RECENT_DEPOSIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_DIFFERENCE_PERCENT = BigInt(5);

type LocalReceipt = {
  kind: string;
  asset: string;
  amount: string;
  confirmedAt: string;
};

/** Compare Stellar amounts exactly at seven decimal places (stroops). */
function units(raw: string): bigint | null {
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,7})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  const value = BigInt(whole) * BigInt(10_000_000) + BigInt(fraction.padEnd(7, "0"));
  return value > BigInt(0) ? value : null;
}

/**
 * Look only at confirmed shield receipts already held by this device. A match
 * is a warning, not a probability or proof of linkage. Missing history never
 * means a withdrawal is safe from correlation.
 */
export function matchesRecentDeposit(
  receipts: readonly LocalReceipt[],
  asset: string,
  amount: string,
  now = Date.now(),
): boolean {
  const withdrawal = units(amount);
  if (withdrawal === null || !Number.isFinite(now)) return false;
  return receipts.some((receipt) => {
    if (receipt.kind !== "shield" || receipt.asset !== asset) return false;
    const at = Date.parse(receipt.confirmedAt);
    if (!Number.isFinite(at) || at > now || now - at > RECENT_DEPOSIT_WINDOW_MS) return false;
    const deposit = units(receipt.amount);
    if (deposit === null) return false;
    const delta = withdrawal > deposit ? withdrawal - deposit : deposit - withdrawal;
    return delta * BigInt(100) <= deposit * MAX_DIFFERENCE_PERCENT;
  });
}
