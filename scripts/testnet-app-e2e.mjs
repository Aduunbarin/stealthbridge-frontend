#!/usr/bin/env node
// Private payment through the real app UI against Stellar Testnet.
//
//   NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL=https://stealthbridge-backend.vercel.app/v1/history npm run build
//   STEALTHBRIDGE_WEB_SESSION_SECRET=$(openssl rand -hex 48) STEALTHBRIDGE_API_URL= \
//     npm run start -- --hostname 127.0.0.1 --port 3200 &
//   SENDER_SECRET=$(stellar keys show sb_usdc_test) RECIPIENT_SECRET=$(stellar keys show sb_usdc_test2) \
//     node scripts/testnet-app-e2e.mjs [--asset USDC] [--base http://127.0.0.1:3200]
//
// Disposable Testnet keys only. The local server lets a key stand in for a
// wallet extension (walletSigner in src/lib/stellar-wallets.ts); everything
// else is the production code path: the SDK, the pinned upstream client served
// from /spp/, browser proving, Testnet RPC. Prints each confirmed tx hash.
import { chromium } from "@playwright/test";
import { Keypair, TransactionBuilder, hash } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg("--base", "http://127.0.0.1:3200");
const ASSET = arg("--asset", "USDC");
const PASSPHRASE = "Test SDF Network ; September 2015";
const sender = Keypair.fromSecret(process.env.SENDER_SECRET ?? "");
const recipient = Keypair.fromSecret(process.env.RECIPIENT_SECRET ?? "");
const sep53 = (kp, message) => Buffer.from(kp.sign(createHash("sha256").update("Stellar Signed Message:\n" + message).digest())).toString("base64");

async function session(browser, kp) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.error(`  [browser] ${m.text().slice(0, 300)}`); });
  await page.exposeBinding("__sbSign", (_src, kind, payload) => {
    if (kind === "tx") { const tx = TransactionBuilder.fromXDR(payload, PASSPHRASE); tx.sign(kp); return tx.toXDR(); }
    if (kind === "auth") return Buffer.from(kp.sign(hash(Buffer.from(payload, "base64")))).toString("base64");
    if (kind === "message") return sep53(kp, payload);
    throw new Error(`unknown ${kind}`);
  });
  await page.addInitScript((address) => {
    const sign = (kind, payload) => window.__sbSign(kind, payload);
    window.__stealthbridgeTestSigner = {
      address,
      signTransaction: (xdr) => sign("tx", xdr),
      signAuthEntry: (entry) => sign("auth", entry),
      signMessage: (message) => sign("message", message),
    };
  }, kp.publicKey());
  await page.goto(`${BASE}/login`);
  const origin = new URL(page.url()).origin;
  const challenge = await page.request.post(`${BASE}/api/auth/challenge`, { data: { address: kp.publicKey() }, headers: { origin } });
  const { message } = await challenge.json();
  const verified = await page.request.post(`${BASE}/api/auth/verify`, { data: { address: kp.publicKey(), signature: sep53(kp, message) }, headers: { origin } });
  if (verified.status() !== 200) throw new Error(`sign-in failed: ${verified.status()}`);
  return page;
}

const hashes = [];
async function confirm(page, step) {
  const t0 = Date.now();
  const receipt = page.getByTestId("confirmed-receipt");
  const failure = page.getByRole("alert").filter({ hasText: /Nothing was sent|refused|declined|didn't answer|isn't enough|not published/ });
  await Promise.race([
    receipt.waitFor({ timeout: 300_000 }),
    failure.waitFor({ timeout: 300_000 }).then(async () => { throw new Error(`${step}: ${await failure.first().innerText()}`); }),
  ]);
  await receipt.locator("summary").click(); // the transaction is behind Details
  const href = await receipt.getByRole("link").first().getAttribute("href");
  const tx = href.split("/").pop();
  hashes.push({ step, tx });
  console.log(`${step} ${tx} (${Math.round((Date.now() - t0) / 1000)} s)`);
}

// The relay needs the backend and its secret, which a local server has not: send from the wallet's own address.
const showSender = (page) => page.getByRole("checkbox", { name: /Hide my address/ }).uncheck({ force: true });

async function unlock(page) {
  const button = page.getByRole("button", { name: "Unlock private balance" }).first();
  if (await button.isVisible()) await button.click();
  const panel = page.getByTestId("unlock-private").first();
  const t0 = Date.now();
  let last = "";
  while (await panel.count()) {
    const now = (await panel.innerText({ timeout: 1_000 }).catch(() => "")).split("\n").slice(1).join(" ").trim();
    if (last && now === "Unlock private balance") throw new Error("unlock failed: see the browser error above");
    if (now && now !== last) console.log(`  unlock ${Math.round((Date.now() - t0) / 1000)} s: ${last = now}`);
    if (await panel.getByRole("alert").count()) throw new Error(`unlock failed: ${now}`);
    if (Date.now() - t0 > 240_000) throw new Error(`unlock not finished after 240 s: ${last}`);
    await page.waitForTimeout(500);
  }
  console.log(`  unlocked in ${Math.round((Date.now() - t0) / 1000)} s`);
}

const browser = await chromium.launch();
try {
  const page = await session(browser, sender);
  console.log(`sender ${sender.publicKey()} → recipient ${recipient.publicKey()} (${ASSET})`);

  await page.goto(`${BASE}/app/shield`);
  await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
  await page.getByRole("textbox", { name: new RegExp(`How much test ${ASSET}`) }).fill("0.6");
  await page.getByRole("button", { name: "Continue" }).click();
  await unlock(page);
  await page.getByRole("button", { name: "Approve in your wallet" }).click();
  await confirm(page, "shield");

  await page.getByRole("navigation", { name: "Product areas" }).getByRole("link", { name: "Send" }).click();
  await page.getByRole("textbox", { name: "Who are you paying?" }).fill(recipient.publicKey());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
  await page.getByRole("textbox", { name: "How much?" }).fill("0.5");
  await page.getByRole("button", { name: "Continue" }).click();
  await showSender(page);
  await page.getByRole("button", { name: "Approve and send privately" }).click();
  await confirm(page, "private-send");

  await page.goto(`${BASE}/app/withdraw`);
  await unlock(page);
  await page.getByRole("radio", { name: new RegExp(ASSET) }).check({ force: true });
  await page.getByRole("textbox", { name: new RegExp(`How much ${ASSET}`) }).fill("0.1");
  await showSender(page);
  await page.getByRole("button", { name: "Approve in your wallet" }).click();
  await confirm(page, "withdraw");

  const other = await session(browser, recipient);
  await other.goto(`${BASE}/app/activity`);
  await unlock(other);
  const received = other.getByTestId("receipt-list").getByText("Received privately").first();
  await received.waitFor({ timeout: 180_000 });
  console.log("recipient: Activity lists the private payment");
  console.log(JSON.stringify(hashes));
} finally {
  await browser.close();
}
