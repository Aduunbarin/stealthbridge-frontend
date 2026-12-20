import { readPayoutList } from "@stealthbridge/sdk/business";
import { forwardSigned } from "@/lib/bff";
import { validOrganizationId } from "@/lib/business-api";
import { guardRead, guardWrite } from "../guard";

/** Payout requests. The SDK builds and checks them in the browser; the backend checks every field and the member's role. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const DOMAIN = "stealthbridge-business-payouts-v1";
const PATH = "/v1/business/payouts";
/** 50 payouts to the longest private address. */
const MAX_BODY = 256_000;
/** 200 of them. */
const MAX_LIST = 1_200_000;

const ACTIONS = new Set(["create", "approve", "reject", "cancel", "submitted"]);
type PayoutAction = { organization_id: string; action: string };
const validAction = (v: unknown): v is PayoutAction =>
  !!v && typeof v === "object" && !Array.isArray(v) && validOrganizationId((v as PayoutAction).organization_id) && ACTIONS.has((v as PayoutAction).action);

export async function GET(request: Request) {
  const g = await guardRead(request, ["organization_id"]);
  if (g instanceof Response) return g;
  const org = g.query.get("organization_id")!;
  return forwardSigned({ account: g.account, domain: DOMAIN, method: "GET", path: PATH, query: g.query, maxResponse: MAX_LIST, validate: (d) => readPayoutList(d, org) !== null });
}
export async function POST(request: Request) {
  const g = await guardWrite(request, MAX_BODY, validAction);
  if (g instanceof Response) return g;
  return forwardSigned({ account: g.account, domain: DOMAIN, method: "POST", path: PATH, body: JSON.stringify(g.body), maxResponse: MAX_LIST, validate: (d) => readPayoutList(d, g.body.organization_id) !== null });
}
