import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/csp";

/**
 * A fresh nonce and the Content-Security-Policy (src/lib/csp.ts) for every
 * page. Next.js reads the nonce from the request's policy and puts it on its
 * own scripts; the root layout puts it on its inline script.
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy({
    nonce,
    dev: process.env.NODE_ENV === "development",
    bootnodeUrl: process.env.NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL?.trim() || undefined,
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not API routes, Next.js assets, the upstream client (/spp/, own policy in next.config.ts) or other static files.
      source: "/((?!api/|_next/static|_next/image|spp/|brand/|favicon\\.ico|.*\\.[a-z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
