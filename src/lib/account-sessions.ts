import { backendUrl, boundedJson, bridgeSecret, signedHeaders } from "@/lib/bff";

/**
 * Server-side sessions (backend /v1/account/sessions). The cookie carries a
 * random session id; the backend records it so an account can list its
 * sessions and sign out everywhere. Server-only.
 */
export const SESSIONS_DOMAIN = "stealthbridge-account-sessions-v1";
export const SESSIONS_PATH = "/v1/account/sessions";

export type SessionCheck = "active" | "revoked" | "unavailable";
export type SessionItem = { session_id: string; label: string; created_at_unix: number; last_seen_unix: number; expires_at_unix: number };

async function call(account: string, method: "GET" | "POST", body = ""): Promise<{ status: number; data: unknown } | null> {
  const secret = bridgeSecret();
  const backend = backendUrl();
  if (!secret || !backend) return null;
  try {
    const response = await fetch(new URL(SESSIONS_PATH, backend), {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
      headers: { accept: "application/json", ...signedHeaders({ secret, domain: SESSIONS_DOMAIN, method, path: SESSIONS_PATH, account, body }) },
      ...(method === "POST" ? { body } : {}),
    });
    const json = response.headers.get("content-type")?.includes("application/json") ? await boundedJson(response, 16_384) : null;
    return { status: response.status, data: json };
  } catch {
    return null;
  }
}

/** A short label for the sessions list, from the user agent. Never the full string. */
export function sessionLabel(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Registers a new session at sign-in. False only when the backend refused it. */
export async function registerSession(account: string, sessionId: string, expires: number, label: string): Promise<boolean> {
  const result = await call(account, "POST", JSON.stringify({ action: "register", session_id: sessionId, label, expires_at_unix: expires }));
  return !result || result.status !== 409;
}

const recent = new Map<string, { state: SessionCheck; at: number }>();
const CACHE_MS = 15_000;

/**
 * Is this session still active? "unavailable" when the backend can't answer
 * (not configured, unreachable, table missing): callers keep the signed
 * cookie in that case rather than locking everyone out.
 */
export async function checkSession(account: string, sessionId: string, now = Date.now()): Promise<SessionCheck> {
  const key = `${account}:${sessionId}`;
  const hit = recent.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.state;
  const result = await call(account, "POST", JSON.stringify({ action: "check", session_id: sessionId }));
  const data = result?.data as { active?: unknown } | null | undefined;
  const state: SessionCheck = result?.status === 200 && typeof data?.active === "boolean" ? (data.active ? "active" : "revoked") : "unavailable";
  if (recent.size > 2000) recent.clear();
  recent.set(key, { state, at: now });
  return state;
}

export function forgetCachedSession(account: string, sessionId: string) {
  recent.delete(`${account}:${sessionId}`);
}

export async function listSessions(account: string): Promise<SessionItem[] | null> {
  const result = await call(account, "GET");
  const items = (result?.data as { items?: unknown } | null | undefined)?.items;
  if (result?.status !== 200 || !Array.isArray(items)) return null;
  return items.filter((i): i is SessionItem => !!i && typeof i === "object" && typeof (i as SessionItem).session_id === "string" && typeof (i as SessionItem).label === "string" && Number.isSafeInteger((i as SessionItem).created_at_unix) && Number.isSafeInteger((i as SessionItem).last_seen_unix));
}

/** Revokes one session, or every session of the account. Null when the backend can't answer. */
export async function revokeSessions(account: string, which: { sessionId: string } | "all"): Promise<number | null> {
  const body = which === "all" ? { action: "revoke_all" } : { action: "revoke", session_id: which.sessionId };
  const result = await call(account, "POST", JSON.stringify(body));
  const revoked = (result?.data as { revoked?: unknown } | null | undefined)?.revoked;
  if (result?.status !== 200 || !Number.isSafeInteger(revoked)) return null;
  recent.clear();
  return revoked as number;
}
