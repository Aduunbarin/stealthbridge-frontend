import { canonicalStellarAccountAddress } from "./stellar-address.ts";

/**
 * API keys and webhooks of a business workspace (backend /v1/business/*).
 * Validators are shared by the BFF routes and the browser; secrets returned
 * once (token_once, signing_secret_once) are shown once and never stored.
 */
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const has = (v: Record<string, unknown>, keys: string[]) => keys.every((k) => Object.hasOwn(v, k));
const uuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const unix = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const text = (v: unknown, min: number, max: number): v is string =>
  typeof v === "string" && [...v].length >= min && [...v].length <= max && v.trim() === v && !/[<>\u0000-\u001f\u007f]/.test(v);
const account = (v: unknown) => typeof v === "string" && canonicalStellarAccountAddress(v) === v;

export const validOrganizationId = uuid;

/* ------------------------------------------------------------ API keys */
export type ApiCredential = {
  id: string; label: string; scopes: string; key_prefix: string;
  created_by: string; created_at_unix: number; revoked_at_unix: number | null;
};
export type IssuedCredential = { issued: true; id: string; key_prefix: string; token_once: string; created_at_unix: number };

/** Scopes the workspace can grant today. The payments API accepts them; a key can't move money. */
export const API_SCOPES = "api:testnet";

export function validApiCredentialList(data: unknown, organizationId: string): data is { items: ApiCredential[] } {
  if (!isObj(data) || data.organization_id !== organizationId || !Array.isArray(data.items) || data.items.length > 25) return false;
  return data.items.every((i) => isObj(i) && has(i, ["id", "label", "scopes", "key_prefix", "created_by", "created_at_unix", "revoked_at_unix"]) &&
    uuid(i.id) && text(i.label, 1, 48) && text(i.scopes, 1, 128) && typeof i.key_prefix === "string" && i.key_prefix.startsWith("sb_test_") &&
    account(i.created_by) && unix(i.created_at_unix) && (i.revoked_at_unix === null || unix(i.revoked_at_unix)));
}
export function validIssuedCredential(data: unknown): data is IssuedCredential {
  return isObj(data) && data.issued === true && uuid(data.id) && typeof data.key_prefix === "string" &&
    typeof data.token_once === "string" && /^sb_test_[0-9a-f]{64}$/.test(data.token_once) && data.token_once.startsWith(data.key_prefix) && unix(data.created_at_unix);
}
export function validRevokedCredential(data: unknown): boolean {
  return isObj(data) && data.revoked === true && uuid(data.id) && unix(data.revoked_at_unix);
}
export function validIssueCredentialInput(v: unknown): v is { organization_id: string; id: string; label: string; scopes: string } {
  return isObj(v) && Object.keys(v).length === 4 && uuid(v.organization_id) && uuid(v.id) && text(v.label, 2, 48) && text(v.scopes, 4, 128);
}
export function validOrgItemInput(v: unknown): v is { organization_id: string; id: string } {
  return isObj(v) && Object.keys(v).length === 2 && uuid(v.organization_id) && uuid(v.id);
}

/* ------------------------------------------------------------ Webhooks */
export const WEBHOOK_EVENTS = [
  "webhook.test", "team.member_joined", "team.member_role_changed", "team.member_removed", "api_credential.created", "api_credential.revoked",
  "payout.status_changed", "payment.status_changed", "anchor_transfer.status_changed",
] as const;
export type Webhook = {
  id: string; endpoint_url: string; subscribed_events: string; secret_prefix: string; enabled: boolean;
  created_by: string; created_at_unix: number; updated_at_unix: number;
};
export type SavedWebhook = { saved: true; id: string; secret_prefix: string; signing_secret_once: string; updated_at_unix: number };
export type WebhookDelivery = {
  id: string; webhook_id: string; event_id: string; event_type: string; status: "delivered" | "failed";
  http_status: number | null; failure: string | null; duration_ms: number; attempted_at_unix: number;
};

/** HTTPS, a DNS name (not an IP literal), default port. The backend checks again, including at delivery. */
export function validWebhookUrl(raw: string): boolean {
  if (raw.length < 12 || raw.length > 256 || raw.trim() !== raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && (u.port === "" || u.port === "443") &&
      /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname) && !/^[\d.]+$/.test(u.hostname) && !/localhost$/i.test(u.hostname);
  } catch { return false; }
}
export function validEventList(v: unknown): v is string {
  if (v === "*") return true;
  if (typeof v !== "string" || v.length < 3 || v.length > 256) return false;
  const parts = v.split(",");
  return new Set(parts).size === parts.length && parts.every((p) => (WEBHOOK_EVENTS as readonly string[]).includes(p));
}
function validWebhook(i: unknown): i is Webhook {
  return isObj(i) && has(i, ["id", "endpoint_url", "subscribed_events", "secret_prefix", "enabled", "created_by", "created_at_unix", "updated_at_unix"]) &&
    uuid(i.id) && typeof i.endpoint_url === "string" && i.endpoint_url.startsWith("https://") && typeof i.subscribed_events === "string" &&
    typeof i.secret_prefix === "string" && typeof i.enabled === "boolean" && account(i.created_by) && unix(i.created_at_unix) && unix(i.updated_at_unix);
}
export function validWebhookList(data: unknown, organizationId: string): data is { items: Webhook[]; supported_events?: string[] } {
  return isObj(data) && data.organization_id === organizationId && Array.isArray(data.items) && data.items.length <= 20 && data.items.every(validWebhook) &&
    (data.supported_events === undefined || (Array.isArray(data.supported_events) && data.supported_events.every((e) => typeof e === "string")));
}
export function validSavedWebhook(data: unknown): data is SavedWebhook {
  return isObj(data) && data.saved === true && uuid(data.id) && typeof data.secret_prefix === "string" &&
    typeof data.signing_secret_once === "string" && data.signing_secret_once.startsWith("sbwh_test_") && unix(data.updated_at_unix);
}
export function validDeletedWebhook(data: unknown): boolean {
  return isObj(data) && data.deleted === true && uuid(data.id);
}
function validDelivery(d: unknown): d is WebhookDelivery {
  return isObj(d) && uuid(d.id) && uuid(d.webhook_id) && typeof d.event_id === "string" && typeof d.event_type === "string" &&
    (d.status === "delivered" || d.status === "failed") && (d.http_status === null || Number.isSafeInteger(d.http_status)) &&
    (d.failure === null || d.failure === undefined || typeof d.failure === "string") && Number.isSafeInteger(d.duration_ms) && unix(d.attempted_at_unix);
}
export function validTestDelivery(data: unknown): data is { delivery: WebhookDelivery; recorded: boolean } {
  return isObj(data) && validDelivery(data.delivery) && typeof data.recorded === "boolean";
}
export function validDeliveryList(data: unknown): data is { deliveries_available: boolean; items: WebhookDelivery[] } {
  return isObj(data) && typeof data.deliveries_available === "boolean" && Array.isArray(data.items) && data.items.length <= 50 && data.items.every(validDelivery);
}
export function validWebhookInput(v: unknown): v is { organization_id: string; id: string; endpoint_url: string; subscribed_events: string; enabled: boolean } {
  return isObj(v) && Object.keys(v).length === 5 && uuid(v.organization_id) && uuid(v.id) && typeof v.endpoint_url === "string" &&
    validWebhookUrl(v.endpoint_url) && validEventList(v.subscribed_events) && typeof v.enabled === "boolean";
}

/* ------------------------------------------------------- browser calls */
export class BusinessApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = "BusinessApiError"; this.status = status; }
}
const MESSAGES: Record<number, string> = {
  401: "Your session expired. Sign in again.",
  403: "Only owners and admins can do this.",
  404: "That item no longer exists. Refresh the list.",
  409: "This was already done or changed meanwhile. Refresh the list.",
  429: "Too many requests. Wait a moment and try again.",
};
async function call<T>(url: string, init: RequestInit, validate: (d: unknown) => d is T): Promise<T> {
  const res = await fetch(url, { cache: "no-store", credentials: "same-origin", ...init, headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  if (!res.ok) throw new BusinessApiError(res.status, MESSAGES[res.status] ?? "The service didn't answer. Nothing was changed; try again.");
  const data: unknown = await res.json();
  if (!validate(data)) throw new BusinessApiError(502, "The response couldn't be verified. Refresh to check.");
  return data;
}
const ok = (check: (d: unknown) => boolean) => (d: unknown): d is unknown => check(d);

export const listApiCredentials = (org: string, signal?: AbortSignal) =>
  call(`/api/business/api-credentials?organization_id=${org}`, { signal }, (d): d is { items: ApiCredential[] } => validApiCredentialList(d, org));
export const issueApiCredential = (org: string, label: string) =>
  call("/api/business/api-credentials", { method: "POST", body: JSON.stringify({ organization_id: org, id: crypto.randomUUID(), label, scopes: API_SCOPES }) }, validIssuedCredential);
export const revokeApiCredential = (org: string, id: string) =>
  call("/api/business/api-credentials", { method: "DELETE", body: JSON.stringify({ organization_id: org, id }) }, ok(validRevokedCredential));

export const listWebhooks = (org: string, signal?: AbortSignal) =>
  call(`/api/business/webhooks?organization_id=${org}`, { signal }, (d): d is { items: Webhook[]; supported_events?: string[] } => validWebhookList(d, org));
export const saveWebhook = (org: string, w: { id: string; endpoint_url: string; subscribed_events: string; enabled: boolean }) =>
  call("/api/business/webhooks", { method: "PUT", body: JSON.stringify({ organization_id: org, ...w }) }, validSavedWebhook);
export const deleteWebhook = (org: string, id: string) =>
  call("/api/business/webhooks", { method: "DELETE", body: JSON.stringify({ organization_id: org, id }) }, ok(validDeletedWebhook));
export const testWebhook = (org: string, id: string) =>
  call("/api/business/webhooks/test", { method: "POST", body: JSON.stringify({ organization_id: org, id }) }, validTestDelivery);
export const listDeliveries = (org: string, webhookId: string, signal?: AbortSignal) =>
  call(`/api/business/webhooks/deliveries?organization_id=${org}&webhook_id=${webhookId}`, { signal }, validDeliveryList);
