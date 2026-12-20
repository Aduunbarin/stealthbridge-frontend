import { NextResponse } from "next/server";
import { currentWalletIdentity } from "@/lib/auth-server";
import { validSameOrigin } from "@/lib/wallet-auth";
import { PRIVATE_HEADERS, backendUrl, boundedJson, boundedText, bridgeSecret, signedHeaders } from "@/lib/bff";
import { issueBody } from "@/lib/relay-tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Has a batch of relay tokens signed for the signed-in user. The values are
 * blinded on the device, so neither this route nor the backend can recognise a
 * token when it is spent. Spending goes from the page straight to the backend,
 * without the session; there is no signed-in route to the relays.
 */
const PATH = "/v1/relay/tokens/issue";
const DOMAIN = "stealthbridge-relay-tokens-v1";
const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: PRIVATE_HEADERS });

export async function POST(request: Request) {
  const identity = await currentWalletIdentity();
  if (!identity) return reply({ error: "SESSION_REQUIRED" }, 401);
  if (!validSameOrigin(request)) return reply({ error: "ORIGIN_REJECTED" }, 403);
  let body: string | null = null;
  try { body = issueBody(JSON.parse(await boundedText(request, 16_384))); } catch { body = null; }
  if (body === null) return reply({ error: "INVALID_REQUEST" }, 400);
  const secret = bridgeSecret();
  const backend = backendUrl();
  if (!secret || !backend) return reply({ error: "RELAY_NOT_CONFIGURED" }, 503);
  // Vercel sets x-forwarded-for; the backend keeps only a day-keyed hash for its per-IP limit.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) ?? "";
  try {
    const res = await fetch(new URL(PATH, backend), {
      method: "POST",
      headers: {
        accept: "application/json",
        ...signedHeaders({ secret, domain: DOMAIN, method: "POST", path: PATH, account: identity.address, body }),
        ...(ip ? { "x-stealthbridge-client-ip": ip } : {}),
      },
      body, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(28_000),
    });
    return reply(await boundedJson(res, 16_384), res.status);
  } catch {
    return reply({ error: "RELAY_UNAVAILABLE" }, 503);
  }
}
