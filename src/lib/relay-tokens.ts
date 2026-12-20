/**
 * Request body for having relay tokens signed (backend
 * `/v1/relay/tokens/issue`): the key's id and up to 20 blinded values, each as
 * long as the 2048-bit key. Returns null for anything else.
 */
export function issueBody(input: unknown): string | null {
  const o = (input && typeof input === "object" && !Array.isArray(input) ? input : null) as { keyId?: unknown; blinded?: unknown } | null;
  if (!o || Object.keys(o).length !== 2 || typeof o.keyId !== "string" || !/^[0-9a-f]{16}$/.test(o.keyId)) return null;
  const { blinded } = o;
  if (!Array.isArray(blinded) || blinded.length < 1 || blinded.length > 20) return null;
  if (!blinded.every((b) => typeof b === "string" && /^[0-9a-f]{512}$/.test(b))) return null;
  return JSON.stringify({ keyId: o.keyId, blinded });
}
