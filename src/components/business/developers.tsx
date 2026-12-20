"use client";
import { Form } from "@/components/ui/form";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Copy, KeyRound, Plus, RefreshCw, Send, Trash2, Webhook as WebhookIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/states";
import {
  deleteWebhook, issueApiCredential, listApiCredentials, listDeliveries, listWebhooks, revokeApiCredential, saveWebhook, testWebhook,
  validWebhookUrl, WEBHOOK_EVENTS, type ApiCredential, type Webhook, type WebhookDelivery,
} from "@/lib/business-api";
import { loadFeatureStatus, type FeatureStatus } from "@/lib/features";
import { NPM_PACKAGE_URL, SDK_INSTALL } from "@/lib/site-links";
import { BusinessGate, formatDate } from "./gate";

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function useLoad<T>(fetcher: (signal: AbortSignal) => Promise<T>) {
  const [load, setLoad] = useState<Load<T>>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fetcher(ctl.signal)
      .then((data) => { if (!ctl.signal.aborted) setLoad({ state: "ready", data }); })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setLoad({ state: "error", message: e instanceof Error ? e.message : "Unavailable." }); });
    return () => ctl.abort();
  }, [fetcher, revision]);
  const refresh = useCallback(() => { setLoad({ state: "loading" }); setRevision((n) => n + 1); }, []);
  return { load, refresh };
}

/** A secret shown exactly once, with copy. */
function OnceSecret({ label, value, onDone }: { label: string; value: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="sb-alert" data-tone="warning" role="status">
      <div className="grid min-w-0 flex-1 gap-2">
        <strong>Copy your {label} now. It won&apos;t be shown again.</strong>
        <code className="sb-mono sb-break">{value}</code>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => { void navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false)); }}>
            {copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
          </button>
          <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={onDone}>I&apos;ve saved it</button>
        </div>
      </div>
    </div>
  );
}

function ApiKeys({ org }: { org: string }) {
  const fetcher = useCallback((s: AbortSignal) => listApiCredentials(org, s), [org]);
  const { load, refresh } = useLoad(fetcher);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const labelOk = label.trim() === label && label.length >= 2 && label.length <= 48 && !/[<>]/.test(label);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!labelOk || busy) return;
    setBusy(true); setError("");
    try { const r = await issueApiCredential(org, label); setSecret(r.token_once); setLabel(""); refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "The key couldn't be created."); }
    finally { setBusy(false); }
  }
  async function revoke(item: ApiCredential) {
    setBusy(true); setError("");
    try { await revokeApiCredential(org, item.id); setConfirm(null); refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "The key couldn't be revoked."); }
    finally { setBusy(false); }
  }
  const items = load.state === "ready" ? load.data.items : [];

  return (
    <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="keys-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="keys-title" className="sb-section-title flex items-center gap-2"><KeyRound size={18} className="text-mint" aria-hidden /> API keys</h2>
          <p className="text-[15px] text-ink-2">Test keys for this workspace. StealthBridge keeps only a hash. They work with the payments API, which records payments your own systems sign. A key can&apos;t move money.</p>
        </div>
        <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={refresh} disabled={load.state === "loading"}><RefreshCw size={14} aria-hidden /> Refresh</button>
      </div>
      {secret ? <OnceSecret label="API key" value={secret} onDone={() => setSecret(null)} /> : null}
      <Form className="grid gap-3 md:grid-cols-[1fr_auto] md:items-start" onSubmit={(e) => void create(e)}>
        <label className="sb-field">
          <span>Key name</span>
          <input className="sb-input" value={label} maxLength={48} placeholder="e.g. Payroll system" autoComplete="off" onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button type="submit" className="sb-btn sb-btn-primary md:mt-[30px]" disabled={!labelOk || busy}><Plus size={15} aria-hidden /> Create key</button>
      </Form>
      {error ? <p className="sb-alert" data-tone="danger" role="alert">{error}</p> : null}
      {load.state === "loading" ? <div role="status" aria-label="Loading API keys"><span className="sb-skeleton block h-12" /></div> : null}
      {load.state === "error" ? <ErrorState title="API keys couldn't be loaded." onRetry={refresh}>{load.message}</ErrorState> : null}
      {load.state === "ready" && items.length === 0 ? <EmptyState compact icon={<KeyRound size={20} aria-hidden />} title="No API keys yet">Create one per system that will call the API.</EmptyState> : null}
      {items.length > 0 ? (
        <ul className="sb-list rounded-[12px] border border-line" aria-label="API keys">
          {items.map((k) => (
            <li key={k.id} className="sb-row flex-wrap" aria-label={k.label}>
              <span className="sb-row-main">
                <strong>{k.label}</strong>
                <span><span className="sb-mono">{k.key_prefix}…</span> · created {formatDate(k.created_at_unix)} by <span className="sb-mono">{short(k.created_by)}</span></span>
              </span>
              <span className="sb-row-end">
                {k.revoked_at_unix ? <Badge tone="failed">Revoked {formatDate(k.revoked_at_unix)}</Badge> : <Badge tone="private">Active</Badge>}
                {!k.revoked_at_unix ? (confirm === k.id ? (
                  <>
                    <button type="button" className="sb-btn sb-btn-danger sb-btn-sm" disabled={busy} onClick={() => void revoke(k)}>Revoke</button>
                    <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => setConfirm(null)}>Keep</button>
                  </>
                ) : <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => setConfirm(k.id)}>Revoke…</button>) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Deliveries({ org, webhook }: { org: string; webhook: string }) {
  const fetcher = useCallback((s: AbortSignal) => listDeliveries(org, webhook, s), [org, webhook]);
  const { load, refresh } = useLoad(fetcher);
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between"><strong className="text-[14px]">Delivery attempts</strong>
        <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={refresh}><RefreshCw size={13} aria-hidden /> Refresh</button></div>
      {load.state === "loading" ? <span className="sb-skeleton block h-8" role="status" aria-label="Loading deliveries" /> : null}
      {load.state === "error" ? <p className="sb-field-error">Delivery attempts couldn&apos;t be loaded.</p> : null}
      {load.state === "ready" && !load.data.deliveries_available ? <p className="sb-subtle">Delivery history isn&apos;t switched on for this deployment yet.</p> : null}
      {load.state === "ready" && load.data.deliveries_available && load.data.items.length === 0 ? <p className="sb-subtle">No attempts yet. Send a test event.</p> : null}
      {load.state === "ready" && load.data.items.length > 0 ? (
        <ul className="m-0 grid list-none gap-1 p-0 text-[14px]">
          {load.data.items.slice(0, 10).map((d: WebhookDelivery) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2">
              <Badge tone={d.status === "delivered" ? "private" : "failed"}>{d.status === "delivered" ? "Delivered" : "Failed"}</Badge>
              <span className="sb-mono">{d.event_type}</span>
              <span className="text-ink-2">{d.http_status ? `HTTP ${d.http_status}` : d.failure ?? ""} · {d.duration_ms} ms · {new Date(d.attempted_at_unix * 1000).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Webhooks({ org }: { org: string }) {
  const fetcher = useCallback((s: AbortSignal) => listWebhooks(org, s), [org]);
  const { load, refresh } = useLoad(fetcher);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["*"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const urlError = url && !validWebhookUrl(url) ? "Use an https:// address with a domain name (no IP addresses or custom ports)." : "";
  const supported = load.state === "ready" && load.data.supported_events?.length ? load.data.supported_events : [...WEBHOOK_EVENTS];

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!url || urlError || busy || events.length === 0) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await saveWebhook(org, { id: crypto.randomUUID(), endpoint_url: url, subscribed_events: events.includes("*") ? "*" : events.join(","), enabled: true });
      setSecret(r.signing_secret_once); setUrl(""); refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "The endpoint couldn't be saved."); }
    finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); setNotice(done); refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "That didn't work. Nothing was changed."); }
    finally { setBusy(false); }
  }
  async function test(w: Webhook) {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await testWebhook(org, w.id);
      setNotice(r.delivery.status === "delivered" ? `Test event delivered (HTTP ${r.delivery.http_status}).` : `Test event failed: ${r.delivery.failure ?? "unknown"}${r.delivery.http_status ? ` (HTTP ${r.delivery.http_status})` : ""}.`);
      setOpen(w.id);
    } catch (err) { setError(err instanceof Error ? err.message : "The test couldn't be sent."); }
    finally { setBusy(false); }
  }
  const toggle = (ev: string) => setEvents((cur) => ev === "*" ? ["*"] : cur.filter((x) => x !== "*").includes(ev) ? cur.filter((x) => x !== ev && x !== "*") : [...cur.filter((x) => x !== "*"), ev]);
  const items = load.state === "ready" ? load.data.items : [];

  return (
    <section className="sb-panel grid gap-5 md:!p-8" aria-labelledby="webhooks-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="webhooks-title" className="sb-section-title flex items-center gap-2"><WebhookIcon size={18} className="text-mint" aria-hidden /> Webhooks</h2>
          <p className="text-[15px] text-ink-2">Signed events about your team and API keys, sent to your HTTPS endpoint. Payment events come with private payouts. Failed deliveries aren&apos;t retried yet.</p>
        </div>
        <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={refresh} disabled={load.state === "loading"}><RefreshCw size={14} aria-hidden /> Refresh</button>
      </div>
      {secret ? <OnceSecret label="signing secret" value={secret} onDone={() => setSecret(null)} /> : null}
      <Form className="grid gap-4" onSubmit={(e) => void add(e)}>
        <label className="sb-field">
          <span>Endpoint URL</span>
          <input className="sb-input sb-mono" value={url} inputMode="url" placeholder="https://example.com/stealthbridge" maxLength={256} autoComplete="off" spellCheck={false}
            aria-invalid={!!urlError || undefined} aria-describedby="webhook-url-hint" onChange={(e) => setUrl(e.target.value.trim())} />
          <span id="webhook-url-hint" className={urlError ? "sb-field-error" : "sb-field-hint"}>{urlError || "We sign each event: x-stealthbridge-signature: t=<unix>,v1=HMAC-SHA256(secret, \"<unix>.<body>\")."}</span>
        </label>
        <fieldset className="grid gap-2 border-0 p-0">
          <legend className="sb-label mb-2">Events</legend>
          <div className="flex flex-wrap gap-2">
            {["*", ...supported].map((ev) => (
              <label key={ev} className="sb-check-chip">
                <input type="checkbox" checked={events.includes(ev)} onChange={() => toggle(ev)} />
                <span className={ev === "*" ? "" : "sb-mono"}>{ev === "*" ? "All events" : ev}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div><button type="submit" className="sb-btn sb-btn-primary" disabled={!url || !!urlError || busy || events.length === 0}><Plus size={15} aria-hidden /> Add endpoint</button></div>
      </Form>
      {error ? <p className="sb-alert" data-tone="danger" role="alert">{error}</p> : null}
      {notice ? <p className="sb-alert" data-tone="success" role="status">{notice}</p> : null}
      {load.state === "loading" ? <div role="status" aria-label="Loading webhooks"><span className="sb-skeleton block h-12" /></div> : null}
      {load.state === "error" ? <ErrorState title="Webhooks couldn't be loaded." onRetry={refresh}>{load.message}</ErrorState> : null}
      {load.state === "ready" && items.length === 0 ? <EmptyState compact icon={<WebhookIcon size={20} aria-hidden />} title="No endpoints yet">Add an HTTPS endpoint to receive events.</EmptyState> : null}
      {items.length > 0 ? (
        <ul className="sb-list rounded-[12px] border border-line" aria-label="Webhook endpoints">
          {items.map((w) => (
            <li key={w.id} className="grid gap-3 px-5 py-4" aria-label={w.endpoint_url}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <strong className="sb-mono sb-break !text-[14px]">{w.endpoint_url}</strong>
                  <span className="text-[14px] text-ink-2">{w.subscribed_events === "*" ? "All events" : w.subscribed_events.split(",").join(", ")} · secret {w.secret_prefix}…</span>
                </span>
                <Badge tone={w.enabled ? "private" : "neutral"}>{w.enabled ? "Enabled" : "Paused"}</Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" disabled={busy} onClick={() => void test(w)}><Send size={14} aria-hidden /> Send test event</button>
                <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy}
                  onClick={() => void act(() => saveWebhook(org, { id: w.id, endpoint_url: w.endpoint_url, subscribed_events: w.subscribed_events, enabled: !w.enabled }).then((r) => setSecret(r.signing_secret_once)), w.enabled ? "Endpoint paused. Its signing secret was rotated." : "Endpoint enabled. Its signing secret was rotated.")}>
                  {w.enabled ? "Pause" : "Enable"}
                </button>
                <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => setOpen(open === w.id ? null : w.id)} aria-expanded={open === w.id}>Deliveries</button>
                <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy} onClick={() => void act(() => deleteWebhook(org, w.id), "Endpoint removed.")}><Trash2 size={14} aria-hidden /> Remove</button>
              </div>
              {open === w.id ? <Deliveries org={org} webhook={w.id} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function ApiStatus() {
  const [status, setStatus] = useState<Load<FeatureStatus>>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    loadFeatureStatus(ctl.signal).then((d) => { if (!ctl.signal.aborted) setStatus({ state: "ready", data: d }); })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setStatus({ state: "error", message: e instanceof Error ? e.message : "" }); });
    return () => ctl.abort();
  }, [revision]);
  return (
    <section className="sb-panel grid gap-3 md:!p-8" aria-labelledby="status-title">
      <h2 id="status-title" className="sb-section-title">API status</h2>
      {status.state === "loading" ? <span className="sb-skeleton block h-6 w-48" role="status" aria-label="Loading API status" /> : null}
      {status.state === "error" ? <ErrorState title="The API didn't answer." onRetry={() => { setStatus({ state: "loading" }); setRevision((n) => n + 1); }} /> : null}
      {status.state === "ready" ? (
        <p className="flex flex-wrap items-center gap-2 text-[15px]">
          <Badge tone="private">Online</Badge> Stellar Testnet · checked {new Date(status.data.observed_at_unix * 1000).toLocaleTimeString()}
        </p>
      ) : null}
    </section>
  );
}

export function BusinessDevelopers({ id }: { id: string }) {
  return (
    <BusinessGate id={id} manage>
      {() => (
        <div className="sb-page">
          <PageHeader title="Developers" description="API keys, webhooks and the SDK for this workspace. Stellar Testnet only." />
          <ApiKeys org={id} />
          <Webhooks org={id} />
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="sb-panel grid content-start gap-3 md:!p-8" aria-labelledby="sdk-title">
              <h2 id="sdk-title" className="sb-section-title">SDK</h2>
              <pre className="sb-code"><code>{SDK_INSTALL}</code></pre>
              <p className="text-[15px] text-ink-2">Private payments on Stellar Testnet, validators and typed clients.</p>
              <div className="flex flex-wrap gap-x-5">
                <a className="sb-link" href="/developers#quickstart">Quickstart</a>
                <a className="sb-link" href={NPM_PACKAGE_URL} target="_blank" rel="noreferrer">npm <ArrowUpRight size={14} aria-hidden /></a>
              </div>
            </section>
            <ApiStatus />
          </div>
        </div>
      )}
    </BusinessGate>
  );
}
