import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DAILY_LIMIT_TEXT, accountErrorMessage, passkeyErrorMessage } from "../src/lib/passkey-errors.ts";
import { validOzRelaySubmission } from "../src/lib/oz-relay.ts";
import { validAccountDestination } from "../src/lib/account-destination.ts";
import { PERSONAL_PASSKEY_TESTNET, accountRelay, buildPasskeyDeployment, encodeAuthEntry, passkeyAccountAddress } from "@stealthbridge/sdk/passkey";
import { StrKey } from "@stellar/stellar-sdk";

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

const guardian = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7));
const record = {
  version: 1, profile: "personal-passkey-v1", networkPassphrase: PERSONAL_PASSKEY_TESTNET.networkPassphrase, guardian,
  credentialId: Buffer.alloc(32, 9).toString("base64url"), publicKey: "04" + "ab".repeat(64), rpId: PERSONAL_PASSKEY_TESTNET.webauthn.rpId,
  keySource: "passkey-prf", shieldedOwner: guardian, createdAt: new Date().toISOString(),
};

test("the SDK's real deployment submission passes the account relay route's shape check and its size limits", async () => {
  record.address = await passkeyAccountAddress(guardian, Buffer.from(record.credentialId, "base64url"));
  const d = await buildPasskeyDeployment(record, { expirationLedger: 1000, nonce: 1n });
  // What deployPasskeyAccount posts to the BFF route: { func, auth: [the guardian's entry] }.
  const submission = { func: d.func, auth: [Buffer.from(encodeAuthEntry(d.entry)).toString("base64")] };
  assert.equal(validOzRelaySubmission(submission), true);
  assert.ok(JSON.stringify(submission).length < 131_072, "stays under the route's body limit");
  assert.equal(validOzRelaySubmission({ ...submission, xdr: "AAAA" }), false);
  assert.equal(PERSONAL_PASSKEY_TESTNET.webauthn.rpId, "stealthbridge.vercel.app");
});

test("the SDK relay client turns the route's replies into the codes the app words", async () => {
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const submission = { func: "AAAA", auth: ["AAAA"] };
  const run = (status, body) => accountRelay("/api/account/smart-accounts/oz/relay", reply(status, body))(submission).catch((e) => e);
  const ok = await accountRelay("/x", reply(200, { success: true, hash: "a".repeat(64), status: "submitted", kind: "deploy" }))(submission);
  assert.deepEqual(ok, { hash: "a".repeat(64), status: "submitted" });
  const noSession = await run(401, { success: false, error: "SESSION_REQUIRED", errorCode: "SESSION_REQUIRED" });
  assert.equal(noSession.code, "RELAY_UNAVAILABLE");
  assert.match(accountErrorMessage(noSession), /sign-in ended/);
  assert.equal((await run(403, { success: false, error: "ORIGIN_REJECTED", errorCode: "ORIGIN_REJECTED" })).code, "RELAY_REFUSED");
  assert.equal((await run(429, { success: false, error: "RATE_LIMITED", errorCode: "RATE_LIMITED" })).code, "RELAY_RATE_LIMITED");
});

test("one RP ID: components never hard-code it", async () => {
  for (const f of ["src/lib/passkey-account.ts", "src/components/passkey/onboarding.tsx", "src/components/settings/security.tsx"]) {
    assert.doesNotMatch(await readFile(f, "utf8"), /stealthbridge\.vercel\.app/, f);
  }
});
