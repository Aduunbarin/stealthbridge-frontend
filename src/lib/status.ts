/**
 * Public status checks, read from the visitor's browser. Each check says what
 * it saw and when; a check that can't be read is "unknown", never a guess.
 * Only public, read-only, address-free endpoints are used.
 */
export const API_BASE = "https://stealthbridge-backend.vercel.app";
/** Same endpoint as TESTNET_RPC_URL in private-payments.ts; not imported so this file stays dependency-free. */
const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const CHECK_TIMEOUT_MS = 8000;
/** The history service is degraded when it trails the chain by more than this. */
/**
 * The app reads only history older than about 5 days from the history service and the
 * rest from Stellar RPC, and the service answers "not ready" (down) before a lag could
 * leave a gap (~2 days). So hours of lag affect no one: degraded only past a day.
 */
export const HISTORY_DEGRADED_MINUTES = 24 * 60;
const SECONDS_PER_LEDGER = 5;

export type CheckState = "operational" | "degraded" | "down" | "unknown";
export type CheckId = "api" | "private-payments" | "history" | "relay" | "rpc";
export type Meter = { label: string; value: number; max: number; unit: string };
export type CheckResult = { id: CheckId; name: string; state: CheckState; detail: string; checkedAt: number; meter?: Meter };

type Fetch = typeof fetch;
type Read = { state: CheckState; detail: string; meter?: Meter };
const unknown = (detail = "Couldn't be read from your browser right now."): Read => ({ state: "unknown", detail });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `/ready`: 200 healthy; 503 with `details.status = "degraded"` means a dependency is unavailable. */
export function readApi(status: number, body: unknown): Read {
  if (status === 200) return { state: "operational", detail: "The StealthBridge API answers and its dependencies are healthy." };
  const degraded = isObj(body) && isObj(body.details) && body.details.status === "degraded";
  if (status === 503 && degraded) return { state: "degraded", detail: "The API answers, but one of its own dependencies is unavailable." };
  return { state: "down", detail: "The API answered with an error." };
}

/** `/v1/diagnostics/features`: private payments are open on Testnet only when the value is "testnet". */
export function readPrivatePayments(body: unknown): Read {
  const f = isObj(body) && isObj(body.features) ? body.features.private_payments : undefined;
  if (typeof f !== "string") return unknown();
  return f === "testnet"
    ? { state: "operational", detail: "Private payments are open on Stellar Testnet." }
    : { state: "down", detail: "Private payments are switched off on the server right now." };
}

/** Minutes behind the chain: ledgers close about every 5 seconds. */
export function lagMinutes(lagLedgers: number): number {
  return Math.round((lagLedgers * SECONDS_PER_LEDGER) / 60);
}
function behind(minutes: number): string {
  if (minutes < 1) return "less than a minute behind";
  if (minutes < 120) return `about ${minutes} minute${minutes === 1 ? "" : "s"} behind`;
  const hours = Math.round(minutes / 60);
  return `about ${hours} hours behind`;
}

/** `/v1/history/health`: the service that lets a new device catch up on pool history. */
export function readHistory(body: unknown): Read {
  if (!isObj(body) || typeof body.ready !== "boolean") return unknown();
  if (!body.ready) return { state: "down", detail: "The history service isn't serving history. New devices can't catch up until it is back." };
  if (!num(body.lagLedgers)) return { state: "operational", detail: "The history service is ready." };
  const minutes = lagMinutes(body.lagLedgers);
  const text = `The history service is ready and ${behind(minutes)} the chain.${minutes >= 60 && minutes <= HISTORY_DEGRADED_MINUTES ? " Recent payments are read straight from Stellar, so this doesn't affect you." : ""}`;
  return minutes > HISTORY_DEGRADED_MINUTES ? { state: "degraded", detail: text } : { state: "operational", detail: text };
}

/** `/v1/relay/private/status`: the shared relay that submits payments so your address isn't shown. */
export function readRelay(body: unknown): Read {
  if (!isObj(body)) return unknown();
  const { configured, channels, channelsBelowThreshold, spentLast24hXlm, dailyBudgetXlm } = body;
  if (typeof configured !== "boolean" || !num(channels) || !num(channelsBelowThreshold) || !num(spentLast24hXlm) || !num(dailyBudgetXlm)) return unknown();
  const meter: Meter = { label: "Network fees paid by the relay in the last 24 hours", value: spentLast24hXlm, max: dailyBudgetXlm, unit: "XLM" };
  if (!configured) return { state: "down", detail: "The relay isn't set up, so Hide my address can't be used.", meter };
  if (dailyBudgetXlm > 0 && spentLast24hXlm >= dailyBudgetXlm) return { state: "down", detail: "The relay reached its daily fee budget and refuses new payments until it resets.", meter };
  if (channels === 0 || channelsBelowThreshold >= channels) return { state: "down", detail: "Every relay channel is low on funds, so Hide my address can't be used until they are topped up.", meter };
  if (channelsBelowThreshold > 0) return { state: "degraded", detail: `${channelsBelowThreshold} of ${channels} relay channels are low on funds. Payments can still be submitted, but more slowly.`, meter };
  return { state: "operational", detail: `All ${channels} relay channels are funded.`, meter };
}

/** Stellar RPC `getHealth`. */
export function readRpc(status: number, body: unknown): Read {
  if (status !== 200) return { state: "down", detail: "Stellar Testnet's public RPC answered with an error." };
  const s = isObj(body) && isObj(body.result) ? body.result.status : undefined;
  if (typeof s !== "string") return unknown();
  return s === "healthy"
    ? { state: "operational", detail: "Stellar Testnet's public RPC reports healthy." }
    : { state: "degraded", detail: `Stellar Testnet's public RPC reports "${s.slice(0, 40)}".` };
}

async function call(fetchFn: Fetch, url: string, init?: RequestInit): Promise<{ status: number; body: unknown } | null> {
  try {
    const res = await fetchFn(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    let body: unknown = null;
    try { body = await res.json(); } catch { /* not JSON: the status still counts */ }
    return { status: res.status, body };
  } catch { return null; }
}

const CHECKS: { id: CheckId; name: string; run: (f: Fetch) => Promise<Read> }[] = [
  { id: "api", name: "StealthBridge API", run: async (f) => { const r = await call(f, `${API_BASE}/ready`); return r ? readApi(r.status, r.body) : unknown(); } },
  { id: "private-payments", name: "Private payments on Testnet", run: async (f) => { const r = await call(f, `${API_BASE}/v1/diagnostics/features`); return r?.status === 200 ? readPrivatePayments(r.body) : unknown(); } },
  { id: "history", name: "History service", run: async (f) => { const r = await call(f, `${API_BASE}/v1/history/health`); return r?.status === 200 ? readHistory(r.body) : unknown(); } },
  { id: "relay", name: "Hide-my-address relay", run: async (f) => { const r = await call(f, `${API_BASE}/v1/relay/private/status`); return r?.status === 200 ? readRelay(r.body) : unknown(); } },
  { id: "rpc", name: "Stellar Testnet RPC", run: async (f) => {
    const r = await call(f, TESTNET_RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }) });
    return r ? readRpc(r.status, r.body) : unknown();
  } },
];

/** Runs every check in parallel; one slow or failing check never blocks the others. */
export async function runChecks(fetchFn: Fetch = fetch, now: () => number = Date.now): Promise<CheckResult[]> {
  return Promise.all(CHECKS.map(async (c) => {
    const read = await c.run(fetchFn).catch(() => unknown());
    return { id: c.id, name: c.name, ...read, checkedAt: now() };
  }));
}

export function overallState(results: readonly CheckResult[]): { state: CheckState; headline: string } {
  const has = (s: CheckState) => results.some((r) => r.state === s);
  if (results.length > 0 && results.every((r) => r.state === "unknown")) return { state: "unknown", headline: "We couldn't read the status right now" };
  if (has("down")) return { state: "down", headline: "Some parts are down" };
  if (has("degraded")) return { state: "degraded", headline: "Some parts are slower than usual" };
  if (has("unknown")) return { state: "unknown", headline: "Everything we could read is working" };
  return { state: "operational", headline: "Everything is working" };
}

export const STATE_LABEL: Record<CheckState, string> = { operational: "Operational", degraded: "Degraded", down: "Down", unknown: "Unknown" };
