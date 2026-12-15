/**
 * Live-site check in real Chromium (run from CI, where *.vercel.app is reachable).
 * Read-only: loads public pages, waits for /status to read its live checks, and,
 * from the live page's origin, makes the cross-origin calls the private client
 * makes (history service getEvents, circuit and client assets). No sign-in,
 * no keys, no writes. Fails if the Content-Security-Policy is missing or not
 * strict, or the browser reports a violation. Screenshots go to LIVE_CHECK_DIR.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const ORIGIN = "https://stealthbridge.vercel.app";
const API = "https://stealthbridge-backend.vercel.app";
const OUT = process.env.LIVE_CHECK_DIR || "live-check";
const EURC_POOL = "CC3ON5MXB3BC6GIOUG55XKGZWOI6J7D62FROSO7ELUNPP6R2AQMJHLXZ";
const FIRST_LEDGER = 6008353;

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
const results = {};
const fail = [];

const home = await page.goto(ORIGIN + "/", { waitUntil: "networkidle", timeout: 60000 });
results.home = home?.status();
if (home?.status() !== 200) fail.push(`/ returned ${home?.status()}`);
// The Content-Security-Policy (src/lib/csp.ts) is enforced: present, no inline or eval'd scripts.
results.csp = home?.headers()["content-security-policy"] ?? null;
const scriptSrc = /(?:^|;)\s*script-src ([^;]*)/.exec(results.csp ?? "")?.[1] ?? "";
if (!results.csp || !/'nonce-/.test(scriptSrc) || /'unsafe-(inline|eval)'/.test(scriptSrc)) fail.push(`Content-Security-Policy missing or not strict: ${results.csp}`);
await page.screenshot({ path: `${OUT}/home.png`, fullPage: true });

const status = await page.goto(ORIGIN + "/status", { waitUntil: "domcontentloaded", timeout: 60000 });
results.status = status?.status();
await page.waitForFunction(() => {
  const items = [...document.querySelectorAll('[data-testid^="check-"]')];
  return items.length > 0 && items.every((el) => el.getAttribute("data-state") && el.getAttribute("data-state") !== "checking");
}, null, { timeout: 45000 }).catch(() => fail.push("/status checks did not finish within 45 s"));
results.checks = await page.$$eval('[data-testid^="check-"]', (els) => els.map((el) => ({ id: el.getAttribute("data-testid"), state: el.getAttribute("data-state") })));
results.overall = await page.locator('[data-testid="overall"]').innerText().catch(() => null);
for (const c of results.checks) if (c.state === "down" || c.state === "unknown") fail.push(`/status ${c.id}: ${c.state}`);
await page.screenshot({ path: `${OUT}/status.png`, fullPage: true });

const app = await page.goto(ORIGIN + "/app", { waitUntil: "domcontentloaded", timeout: 60000 });
results.app = { status: app?.status(), url: page.url() };
if (!/\/login/.test(page.url())) fail.push(`/app did not lead to sign-in (${page.url()})`);

// The private client's cross-origin reads, from the live page.
results.client = await page.evaluate(async ({ API, EURC_POOL, FIRST_LEDGER }) => {
  const rpc = (method, params) => fetch(`${API}/v1/history`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }) }).then((r) => r.json());
  const events = await rpc("getEvents", { startLedger: FIRST_LEDGER, filters: [{ type: "contract", topics: [["**"]], contractIds: [EURC_POOL] }], pagination: { limit: 5 } });
  const latest = await rpc("getLatestLedger");
  const asset = async (p) => (await fetch(p, { cache: "no-store" })).status;
  return {
    historyEvents: events.result?.events?.length ?? null, historyError: events.error ?? null,
    firstEventLedger: events.result?.events?.[0]?.ledger ?? null, latestLedger: latest.result?.sequence ?? null,
    clientJs: await asset("/spp/js/index.js"), circuits: await asset("/spp/dist/circuits/circuits.json"),
  };
}, { API, EURC_POOL, FIRST_LEDGER });
if (!(results.client.historyEvents > 0)) fail.push(`history getEvents from the live page: ${JSON.stringify(results.client.historyError ?? results.client)}`);
if (results.client.clientJs !== 200 || results.client.circuits !== 200) fail.push("client or circuit assets not served");

results.errors = errors;
for (const e of errors) if (/Content.Security.Policy/i.test(e)) fail.push(`CSP violation: ${e}`);
results.failures = fail;
await writeFile(`${OUT}/result.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
process.exit(fail.length ? 1 : 0);
