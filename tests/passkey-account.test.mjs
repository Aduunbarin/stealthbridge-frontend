import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DAILY_LIMIT_TEXT, accountErrorMessage, passkeyErrorMessage } from "../src/lib/passkey-errors.ts";
import { issueBody } from "../src/lib/relay-tokens.ts";
import { validAccountDestination } from "../src/lib/account-destination.ts";
import { PERSONAL_PASSKEY_TESTNET, accountRelay } from "@stealthbridge/sdk/passkey";

const code = (c, message = "x") => Object.assign(new Error(message), { code: c });

test("every passkey failure code has its own plain-language text, with no engineering words", () => {
  const texts = ["PASSKEY_UNAVAILABLE", "PASSKEY_REJECTED", "BACKUP_REQUIRED", "ACCOUNT_MISMATCH"].map((c) => passkeyErrorMessage(code(c)));
  for (const t of texts) { assert.ok(t); assert.doesNotMatch(t, /soroban|xdr|groth16|nullifier|contract|WebAuthn|PRF/i); }
  assert.equal(new Set(texts).size, 4);
  assert.match(texts[0], /Stellar wallet instead/);
  assert.match(texts[1], /Nothing was created or sent/);
  assert.match(texts[2], /backup/i);
  assert.equal(passkeyErrorMessage(code("NETWORK")), null);
});

test("the daily limit is stated the same way everywhere and matches the account profile", () => {
  assert.equal(DAILY_LIMIT_TEXT, "100 EURC and 100 USDC a day");
  for (const asset of ["EURC", "USDC"]) assert.equal(PERSONAL_PASSKEY_TESTNET.pools.find((p) => p.asset === asset)?.dailyLimit, "1000000000");
});

test("account errors say nothing was created, and name the fee service when the relay fails", () => {
  assert.match(accountErrorMessage(code("RELAY_UNAVAILABLE")), /pays the network fee.*Nothing was created/);
  assert.match(accountErrorMessage(code("RELAY_RATE_LIMITED"), "replace"), /Your passkey wasn't replaced/);
  assert.match(accountErrorMessage(code("RELAY_REFUSED", "refused (X)")), /refused to sponsor/);
  assert.match(accountErrorMessage({ code: -1, message: "User declined" }), /wallet declined/);
  assert.match(accountErrorMessage(code("RELAY_UNAVAILABLE", "The relay isn't available (SESSION_REQUIRED). Nothing was sent.")), /sign-in ended/);
  assert.match(accountErrorMessage(code("KEYS_MISSING"), "restore"), /backup file instead/);
  assert.match(accountErrorMessage(code("KEYS_MISSING"), "replace"), /wasn't replaced.*backup file first/);
  assert.match(accountErrorMessage(code("ACCOUNT_NOT_FOUND"), "restore"), /account's address and your backup file/);
  assert.doesNotMatch(accountErrorMessage(new Error("boom")), /boom/);
});

test("the passkey sign-in path is a whitelisted destination", () => {
  assert.equal(validAccountDestination("/app/passkey/new"), true);
  assert.equal(validAccountDestination("/app/passkey/old"), false);
});

test("relay tokens: the route forwards only a key id and 1 to 20 blinded values, for a same-origin session", async () => {
  const ok = { keyId: "0123456789abcdef", blinded: ["ab".repeat(256)] };
  assert.deepEqual(JSON.parse(issueBody(ok)), ok);
  for (const bad of [null, [], {}, { ...ok, account: "G" }, { ...ok, keyId: "X" }, { ...ok, blinded: [] }, { ...ok, blinded: ["ab"] }, { ...ok, blinded: Array(21).fill(ok.blinded[0]) }]) assert.equal(issueBody(bad), null);
  const route = await readFile("src/app/api/relay/tokens/route.ts", "utf8");
  for (const need of [/currentWalletIdentity\(\)/, /validSameOrigin\(request\)/, /x-stealthbridge-client-ip/, /stealthbridge-relay-tokens-v1/]) assert.match(route, need);
});

test("the relays are called on the backend's origin with a token, never through a signed-in route", async () => {
  const lib = await readFile("src/lib/private-payments.ts", "utf8");
  assert.match(lib, /RELAY_URL = `\$\{API_BASE\}\/v1\/relay\/private`/);
  assert.match(lib, /ACCOUNT_RELAY_URL = `\$\{API_BASE\}\/v1\/account\/smart-accounts\/oz\/relay`/);
  const seen = [];
  const tokens = { available: async () => 1, refill: async () => 1, take: async () => "v1.token" };
  const fetchIt = (status, body) => async (url, init) => { seen.push([init.credentials, init.headers["x-stealthbridge-relay-token"]]); return Response.json(body, { status }); };
  const run = (status, body) => accountRelay("https://api.test/relay", { tokens, fetch: fetchIt(status, body) })({ func: "AAAA", auth: ["AAAA"] }).catch((e) => e);
  assert.deepEqual(await run(200, { success: true, hash: "a".repeat(64), status: "submitted", kind: "deploy" }), { hash: "a".repeat(64), status: "submitted" });
  assert.deepEqual(seen, [["omit", "v1.token"]]);
  assert.equal((await run(403, { success: false, error: "POOL_NOT_ALLOWED" })).code, "RELAY_REFUSED");
  assert.equal((await run(429, { success: false, error: "RATE_LIMITED_IP" })).code, "RELAY_RATE_LIMITED");
  assert.match(accountErrorMessage(code("RELAY_UNAVAILABLE", "Relay tokens aren't available (SESSION_REQUIRED). Nothing was sent.")), /sign-in ended/);
});

test("one RP ID: components never hard-code it", async () => {
  for (const f of ["src/lib/passkey-account.ts", "src/components/passkey/onboarding.tsx", "src/components/settings/security.tsx"]) {
    assert.doesNotMatch(await readFile(f, "utf8"), /stealthbridge\.vercel\.app/, f);
  }
});
