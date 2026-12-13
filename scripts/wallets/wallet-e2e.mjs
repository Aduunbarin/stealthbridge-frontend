#!/usr/bin/env node
// A private payment through the app with a REAL browser wallet extension.
//
//   node scripts/wallets/wallet-e2e.mjs --wallet varial --ext <unpacked extension dir> \
//     --accounts <accounts.json> [--base http://localhost:3200] [--asset USDC] [--steps connect,unlock,shield,send,withdraw]
//
// The extension is loaded unpacked into Playwright Chromium with a disposable
// Testnet account (accounts.json: { <wallet>: { mnemonic, address } }, see
// accounts.mjs). Every signature goes through the extension's own popup; this
// script only clicks its approve button. The app runs as the production build
// (`npm run start`) with Document-Isolation-Policy on /app.
// Prints one line per step: ok/fail, what the wallet did, tx hash.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { WALLETS } from "./drivers.mjs";

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const WALLET = arg("--wallet", "varial");
const EXT = arg("--ext");
const BASE = arg("--base", "http://localhost:3200");
const ASSET = arg("--asset", "USDC");
// DEBUG_POPUPS=1 logs wallet pages; screenshots go to DEBUG_DIR (default: the OS temp folder).
const DEBUG_DIR = process.env.DEBUG_DIR || (await import("node:os")).tmpdir();
const STEPS = arg("--steps", "connect,unlock,shield,send,withdraw").split(",");
const TO = arg("--to");
const accounts = JSON.parse(readFileSync(arg("--accounts"), "utf8"));
const account = accounts[WALLET];
const driver = WALLETS[WALLET];
if (!driver || !EXT || !account) throw new Error("usage: --wallet varial|xbull --ext <dir> --accounts <file>");

const PASSWORD = "Disposable-test-1";
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: process.env.HEADED !== "1",
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const results = [];
const record = (step, ok, detail) => { results.push({ step, ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${step}${detail ? ` ${detail}` : ""}`); };

try {
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const extId = sw.url().split("/")[2];
  await driver.onboard({ ctx, sw, extId, mnemonic: account.mnemonic, password: PASSWORD });
  // Approve every popup the extension opens, until the run ends.
  const popups = [];
  const isWalletPage = async (p) => {
    for (let i = 0; i < 20 && !p.isClosed(); i++) { if (p.url().startsWith(`chrome-extension://${extId}/`)) return true; await p.waitForTimeout(250).catch(() => {}); }
    return false;
  };
  ctx.on("page", (p) => {
    if (process.env.DEBUG_POPUPS) setTimeout(async () => { console.log(`  [debug] page ${p.url()}`); await p.screenshot({ path: `${DEBUG_DIR}/popup-${Date.now()}.png` }).catch(() => {}); }, 3000);
    popups.push(isWalletPage(p).then((yes) => yes && driver.approve(p, { password: PASSWORD, extId })).catch((e) => console.error(`  [popup] ${e.message.split("\n")[0]}`)));
  });

  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.error(`  [app] ${m.text().slice(0, 240)}`); });

  // Connect and sign in.
  await page.goto(`${BASE}/login`);
  await page.getByRole("button", { name: /Connect a Stellar wallet/ }).click();
  await page.locator("li").filter({ hasText: driver.pickerName }).first().click();
  await page.waitForURL(/\/app/, { timeout: 120_000 }).then(() => record("connect", true, `signed in as ${account.address.slice(0, 8)}…`), async (e) => {
    record("connect", false, e.message.split("\n")[0]);
    if (process.env.DEBUG_POPUPS) for (const [i, p] of ctx.pages().entries()) { console.log(`  [debug] open ${p.url()}: ${(await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`); await p.screenshot({ path: `${DEBUG_DIR}/end-${i}.png` }).catch(() => {}); }
    throw e;
  });

  const confirm = async (step) => {
    const t0 = Date.now();
    const receipt = page.getByTestId("confirmed-receipt");
    const failure = page.getByRole("alert").filter({ hasText: /Nothing was sent|refused|declined|didn't answer|isn't enough|not published|can't do that/ });
    const outcome = await Promise.race([
      receipt.waitFor({ timeout: 300_000 }).then(() => "ok"),
      failure.waitFor({ timeout: 300_000 }).then(async () => `error: ${await failure.first().innerText()}`),
    ]);
    if (outcome !== "ok") { record(step, false, outcome); return false; }
    const tx = (await receipt.getByRole("link").getAttribute("href")).split("/").pop();
    record(step, true, `${tx} (${Math.round((Date.now() - t0) / 1000)} s)`);
    return true;
  };
  const unlock = async () => {
    const button = page.getByRole("button", { name: "Unlock private balance" }).first();
    if (!(await button.isVisible().catch(() => false))) return true;
    await button.click();
    const err = page.getByTestId("unlock-private").getByRole("alert");
    const r = await Promise.race([
      page.getByTestId("unlock-private").first().waitFor({ state: "detached", timeout: 180_000 }).then(() => "ok"),
      err.waitFor({ timeout: 180_000 }).then(async () => `error: ${await err.innerText()}`),
    ]);
    return r;
  };

  if (STEPS.includes("unlock")) {
    await page.goto(`${BASE}/app/settings#keys`);
    const r = await unlock();
    const source = r === "ok" ? await page.locator("#keys").innerText().catch(() => "") : "";
    record("unlock", r === "ok", r === "ok" ? (/device key|this device's key/i.test(source) ? "device key" : "wallet message (SEP-53)") : r);
  }
  if (STEPS.includes("register")) {
    await page.goto(`${BASE}/app/receive`);
    await unlock();
    await page.getByTestId("shielded-address").waitFor({ timeout: 120_000 });
    const turnOn = page.getByRole("button", { name: "Turn on private receiving" });
    if (await turnOn.isVisible().catch(() => false)) { await turnOn.click(); await confirm("register"); }
    else record("register", true, "already registered");
  }
  if (STEPS.includes("shield")) {
    await page.goto(`${BASE}/app/shield`);
    await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
    await page.getByRole("textbox", { name: new RegExp(`How much test ${ASSET}`) }).fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    await unlock();
    await page.getByRole("button", { name: "Approve in your wallet" }).click();
    await confirm("shield");
  }
  if (STEPS.includes("send")) {
    const to = TO ?? Object.entries(accounts).find(([k]) => k !== WALLET)?.[1].address;
    await page.goto(`${BASE}/app/send`);
    await page.getByRole("textbox", { name: "Who are you paying?" }).fill(to);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
    await page.getByRole("textbox", { name: "How much?" }).fill("0.3");
    await page.getByRole("button", { name: "Continue" }).click();
    await unlock();
    await page.getByRole("button", { name: "Approve and send privately" }).click();
    await confirm("send");
  }
  if (STEPS.includes("withdraw")) {
    await page.goto(`${BASE}/app/withdraw`);
    await unlock();
    await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
    await page.getByRole("textbox", { name: new RegExp(`How much ${ASSET}`) }).fill("0.2");
    await page.getByRole("button", { name: "Approve in your wallet" }).click();
    await confirm("withdraw");
  }
  if (STEPS.includes("scan")) {
    await page.goto(`${BASE}/app/activity`);
    await unlock();
    const found = await page.getByTestId("receipt-list").getByText("Received privately").first().waitFor({ timeout: 180_000 }).then(() => true, () => false);
    record("scan", found, found ? "Activity lists the received payment" : "no received payment found");
  }
  await Promise.allSettled(popups);
} finally {
  console.log(JSON.stringify({ wallet: WALLET, address: account.address, results }));
  await ctx.close();
}
