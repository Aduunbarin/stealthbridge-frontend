import { NextResponse } from "next/server";
import { currentWalletIdentity } from "@/lib/auth-server";
import { validSameOrigin } from "@/lib/wallet-auth";
import { PRIVATE_HEADERS, backendUrl, boundedText, bridgeSecret, signedHeaders } from "@/lib/bff";
import { relayBody } from "@/lib/private-relay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Hidden-sender relay (`relayUrl` of the SDK's private client): lease a
 * shared channel account, have it sign one pool transaction, release it. The
 * backend checks every transaction before signing. Requires a session; the
 * body is rebuilt from validated fields and carries no keys or addresses of
 * the user.
 */
const DOMAIN = "stealthbridge-private-relay-v1";
const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: PRIVATE_HEADERS });

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action !== "lease" && action !== "sign" && action !== "release") return reply({ error: "NOT_FOUND" }, 404);
  const identity = await currentWalletIdentity();
  if (!identity) return reply({ error: "SESSION_REQUIRED" }, 401);
  if (!validSameOrigin(request)) return reply({ error: "ORIGIN_REJECTED" }, 403);
  const secret = bridgeSecret();
  const backend = backendUrl();
  if (!secret || !backend) return reply({ error: "RELAY_NOT_CONFIGURED" }, 503);
  let body: string | null = null;
  try { body = relayBody(action, JSON.parse(await boundedText(request, 131_072) || "{}")); } catch { body = null; }
  if (body === null) return reply({ error: "INVALID_REQUEST" }, 400);
  const path = `/v1/relay/private/${action}`;
  // Vercel sets x-forwarded-for; the backend keeps only a day-keyed hash for its per-IP limit.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) ?? "";
  try {
    const res = await fetch(new URL(path, backend), {
      method: "POST",
      headers: {
        accept: "application/json",
        ...signedHeaders({ secret, domain: DOMAIN, method: "POST", path, account: identity.address, body }),
        ...(ip ? { "x-stealthbridge-client-ip": ip } : {}),
      },
      body, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(28_000),
    });
    if (res.status === 204) return new NextResponse(null, { status: 204, headers: PRIVATE_HEADERS });
    const text = await res.text();
    if (text.length > 131_072) throw Error("OVERSIZED");
    return reply(text ? JSON.parse(text) : { error: "EMPTY_RESPONSE" }, res.status);
  } catch {
    return reply({ error: "RELAY_UNAVAILABLE" }, 503);
  }
}
