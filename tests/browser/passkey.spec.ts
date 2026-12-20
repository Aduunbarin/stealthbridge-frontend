import { RELAY_NOTE } from "../../src/lib/relay-note";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { createHash, sign, type KeyObject } from "node:crypto";
import { signIn } from "./instruction-auth-helper";
import { fakeStellar } from "./fake-stellar";

/**
 * Passkey accounts in a real Chromium with its virtual WebAuthn authenticator
 * (CDP WebAuthn.addVirtualAuthenticator). The real SDK creates the passkey
 * (with and without the PRF extension), stores the account record and makes
 * the key backup. No Testnet writes: the deployment is a stand-in, restore and
 * rotation run the SDK against a fake Stellar RPC (fake-stellar.ts), and the
 * private payments client is a stand-in (as in private-payments.spec.ts).
 *
 * A browser accepts no RP ID of 127.0.0.1, so these tests run on `localhost`;
 * the app uses the SDK profile's RP ID everywhere else.
 */
const BASE = "http://localhost:3199";

let authenticatorId = "";
async function authenticator(page: Page, prf: boolean): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  ({ authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf },
  }));
  return cdp;
}

/** Stand-ins: the deployment (recorded on the fake chain when there is one) and the private client. */
async function standIns(page: Page, o: { deployFails?: string } = {}) {
  await page.addInitScript(({ deployFails }) => {
    const w = window as unknown as Record<string, unknown> & { __calls: string[]; __cspViolations: string[] };
    w.__calls = [];
    // Content-Security-Policy violations (src/lib/csp.ts): passkey onboarding must cause none.
    w.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => w.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
    w.__stealthbridgePasskey = {
      async deploy(record: { address: string }) {
        w.__calls.push("deploy");
        if (deployFails) throw Object.assign(new Error(deployFails), { code: deployFails });
        await (w.__chainAdd as ((r: unknown) => Promise<void>) | undefined)?.(record);
        return { address: record.address, txHash: "ab".repeat(32), ledger: 6_100_000 };
      },
    };
    const receipts: unknown[] = [];
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let account = "";
    w.__stealthbridgePrivateClient = {
      network: "testnet",
      async connectPasskey(a: { address: string; record: { rotated?: boolean } }) { account = a.address; w.__calls.push(`connectPasskey:${a.address}`); if (a.record.rotated) w.__calls.push("rotated"); return { walletId: "passkey", walletName: "Passkey account", address: a.address, signMessage: false, signAuthEntry: true, keySource: "passkey-prf", hardware: false }; },
      async connectSigner() { w.__calls.push("connectSigner"); throw Error("a passkey session must not use the wallet"); },
      async sync() { return { syncedThroughLedger: 6_100_000, newReceipts: 0 }; },
      async balances() { return { public: [{ asset: "EURC", amount: "25" }, { asset: "USDC", amount: "0" }], private: [{ asset: "EURC", amount: "5" }], syncedThroughLedger: 6_100_000 }; },
      async receipts() { return [...receipts]; },
      async shield(asset: string, amount: string, o: { onProgress?: (e: unknown) => void }) {
        o.onProgress?.({ stage: "awaiting-signature" }); await wait(900);
        w.__calls.push(`shield:${asset}:${amount}`);
        const r = { id: "s1", kind: "shield", asset, amount, confirmedAt: new Date().toISOString(), ledger: 6_100_001, txHash: "ab".repeat(32), rows: [{ label: "Your passkey account", value: account, visibility: "public" }] };
        receipts.unshift(r); return r;
      },
      async sendPrivately(_to: string, asset: string, amount: string, o: { hideSender?: boolean } = {}) {
        w.__calls.push(o.hideSender ? "send:hidden" : "send:own");
        const r = { id: "p1", kind: "private-send", asset, amount, confirmedAt: new Date().toISOString(), ledger: 6_100_002, txHash: "cd".repeat(32), rows: [] };
        receipts.unshift(r); return r;
      },
      async withdraw(to: string, asset: string, amount: string, o: { hideSender?: boolean } = {}) {
        w.__calls.push(o.hideSender ? "withdraw:hidden" : "withdraw:own", `withdraw-to:${to}`);
        const r = { id: "w1", kind: "withdraw", asset, amount, confirmedAt: new Date().toISOString(), ledger: 6_100_003, txHash: "ef".repeat(32), rows: [] };
        receipts.unshift(r); return r;
      },
      async register() { w.__calls.push("register"); throw Error("a passkey account can't register"); },
      async getShieldedAddress() { return { value: "sbz1:" + "a".repeat(64) + ":" + "b".repeat(128), owner: "", registered: false }; },
      async lastBackupAt() { return null; },
    };
  }, { deployFails: o.deployFails ?? "" });
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);
const cspViolations = (page: Page) => page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations);

/** Create the passkey in the UI. Returns once the wizard shows the next step. */
async function createPasskey(page: Page) {
  await page.goto(`${BASE}/app/passkey/new`);
  await expect(page.getByTestId("passkey-explainer")).toBeVisible();
  await page.getByRole("button", { name: "Create a passkey" }).click();
}

async function finishDeploy(page: Page) {
  await page.getByRole("button", { name: /Approve in your wallet and create the account/ }).click();
  await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
}

const PASS = "a long passphrase 123";

async function backupStep(page: Page) {
  await expect(page.getByTestId("backup-why")).toBeVisible();
  const dl = page.waitForEvent("download");
  await page.getByLabel("Passphrase for the backup file").fill("a long passphrase 123");
  await page.getByRole("button", { name: /Encrypt and download/ }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^stealthbridge-keys-.*\.json$/);
  await page.getByRole("button", { name: "Continue" }).click();
  return file.path();
}

/** A finished passkey account on `localhost`, ready to use in passkey mode. */
async function accountReady(page: Page, prf: boolean): Promise<{ guardian: string }> {
  await authenticator(page, prf);
  await standIns(page);
  const guardian = await signIn(page, BASE);
  await createPasskey(page);
  if (!prf) await backupStep(page);
  await finishDeploy(page);
  return { guardian };
}

/** A valid Testnet-style account that is neither the recovery wallet nor the passkey account. */
const OTHER_ACCOUNT = "GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX";
/** Whether every recipient the app looks up exists on Stellar. */
async function recipientAnswers(page: Page, found: boolean) {
  const url = "**/api/public/classic-recipient/*";
  await page.unroute(url);
  await page.route(url, (route) => route.fulfill({ json: {
    schema_version: 1, network: "testnet", source: "stellar-horizon/account-presence", address: route.request().url().split("/").pop(),
    observed_at_unix: Math.floor(Date.now() / 1000), classic_account_found: found, ownership_verified: false, asset_acceptance_verified: false, payment_execution_enabled: false,
  } }));
}

/**
 * A finished account on the fake chain, whose recovery wallet can sign.
 * Returns the chain, the authenticator and the backup file (without PRF).
 */
async function accountOnChain(page: Page, prf: boolean) {
  const chain = await fakeStellar(page);
  await page.exposeFunction("__chainAdd", (r: Parameters<typeof chain.add>[0]) => chain.add(r));
  const cdp = await authenticator(page, prf);
  await standIns(page);
  let key!: KeyObject;
  const guardian = await signIn(page, BASE, (k) => { key = k; });
  await page.exposeFunction("__walletSign", (entry: string) => sign(null, createHash("sha256").update(Buffer.from(entry, "base64")).digest(), key).toString("base64"));
  await page.addInitScript((address) => {
    const w = window as unknown as Record<string, unknown> & { __walletSign: (e: string) => Promise<string> };
    w.__stealthbridgeTestSigner = { address, signAuthEntry: (e: string) => w.__walletSign(e), signTransaction: async (x: string) => x, signMessage: async () => { throw Error("not used"); } };
  }, guardian);
  await createPasskey(page);
  const backup = prf ? null : await backupStep(page);
  await finishDeploy(page);
  const account = [...chain.accounts.keys()][0]!;
  return { chain, cdp, guardian, account, backup };
}

/** The same passkeys on a browser that has none of this app's data (the session stays signed in). */
async function newDevice(page: Page, cdp: CDPSession) {
  await page.goto("about:blank");
  await cdp.send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "indexeddb,local_storage,cache_storage" });
  await page.goto(`${BASE}/app/passkey/new`);
  await page.getByRole("button", { name: "I already have a passkey account" }).click();
}

async function openWithBackup(page: Page, file: string, passphrase = PASS) {
  const form = page.getByTestId("restore-with-backup");
  await form.getByLabel("Backup file").setInputFiles(file);
  await form.getByLabel("Passphrase").fill(passphrase);
  await form.getByRole("button", { name: "Open my account" }).click();
}

const RECOVERY_PASS = "recovery passphrase 456";
/** Make the separate recovery key; returns its downloaded file. */
async function saveRecoveryKey(page: Page) {
  const form = page.getByTestId("make-recovery-key");
  await form.getByLabel("Passphrase for the recovery key file").fill("short");
  await form.getByRole("button", { name: "Make and download the recovery key" }).click();
  await expect(form.getByRole("alert")).toContainText("at least 12 characters");
  await expect(page.getByRole("button", { name: "Create a passkey" })).toBeDisabled();
  const dl = page.waitForEvent("download");
  await form.getByLabel("Passphrase for the recovery key file").fill(RECOVERY_PASS);
  await form.getByRole("button", { name: "Make and download the recovery key" }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^stealthbridge-recovery-key-.*\.json$/);
  return file.path();
}
async function openRecoveryFile(page: Page, file: string, passphrase = RECOVERY_PASS) {
  const form = page.getByTestId("open-recovery-key");
  await form.getByLabel("Recovery key file").setInputFiles(file);
  await form.getByLabel("Recovery key passphrase").fill(passphrase);
  await form.getByRole("button", { name: "Open the recovery key" }).click();
}

test.describe("relay token route (session, origin, body limits)", () => {
  const route = "/api/relay/tokens";
  const ok = { keyId: "0123456789abcdef", blinded: ["ab".repeat(256)] };
  const origin = "http://127.0.0.1:3199";

  test("needs a session and this origin, checks bodies, and the old signed-in relay routes are gone", async ({ page, request }) => {
    expect((await request.post(route, { data: ok, headers: { origin } })).status()).toBe(401);
    await signIn(page);
    expect((await page.request.post(route, { data: ok, headers: { origin: "https://evil.example" } })).status()).toBe(403);
    for (const bad of [{ ...ok, account: "G" }, { ...ok, blinded: [] }, { ...ok, blinded: Array(40).fill(ok.blinded[0]) }]) {
      expect((await page.request.post(route, { data: bad, headers: { origin } })).status()).toBe(400);
    }
    // A valid body on a server without the bridge secret (this one) is not forwarded anywhere.
    const valid = await page.request.post(route, { data: ok, headers: { origin } });
    expect(valid.status()).toBe(503);
    expect((await valid.json()).error).toBe("RELAY_NOT_CONFIGURED");
    for (const old of ["/api/relay/private/lease", "/api/account/smart-accounts/oz/relay"]) {
      expect((await page.request.post(old, { data: {}, headers: { origin } })).status()).toBe(404);
    }
  });
});

test.describe("passkey account in a browser with a virtual authenticator", () => {
  test("sign-in offers the passkey path next to any wallet, in plain words", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /Connect a Stellar wallet/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create an account with a passkey" })).toBeVisible();
    const note = await page.getByTestId("passkey-path-note").innerText();
    expect(note).toMatch(/payment key/);
    expect(note).toMatch(/recovery key/);
    expect(note).not.toMatch(/soroban|xdr|groth16|nullifier/i);
  });

  test("with PRF: one passkey prompt, no backup step, deploy with the wallet, address only behind Details", async ({ page }) => {
    await authenticator(page, true);
    await standIns(page);
    await signIn(page, BASE);
    await createPasskey(page);
    // The real SDK read PRF output from the virtual authenticator: no backup step is forced.
    await expect(page.getByRole("heading", { name: "Create the account on Stellar" })).toBeVisible();
    await expect(page.getByTestId("backup-why")).toHaveCount(0);
    await expect(page.getByText(/StealthBridge pays the network fee/)).toBeVisible();
    await finishDeploy(page);
    await expect(page.getByText(/Your private keys come from your passkey/)).toBeVisible();
    expect(await calls(page)).toEqual(["deploy"]);
    expect(await cspViolations(page)).toEqual([]);
    const address = page.getByText(/^C[A-Z2-7]{55}$/).first();
    await expect(address).toBeHidden();
    await page.getByText("Details", { exact: true }).click();
    await expect(address).toBeVisible();
  });

  test("without PRF: the encrypted backup is required before the account is created, and says why", async ({ page }) => {
    await authenticator(page, false);
    await standIns(page);
    await signIn(page, BASE);
    await createPasskey(page);
    await expect(page.getByRole("heading", { name: "Save a backup of your private keys" })).toBeVisible();
    await expect(page.getByTestId("backup-why")).toContainText("can't recreate your private keys");
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByLabel("Passphrase for the backup file").fill("short");
    await page.getByRole("button", { name: /Encrypt and download/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "at least 12 characters" })).toBeVisible();
    await backupStep(page);
    await expect(page.getByRole("heading", { name: "Create the account on Stellar" })).toBeVisible();
    await finishDeploy(page);
    await expect(page.getByText(/Your private keys are kept on this device/)).toBeVisible();
    expect(await cspViolations(page)).toEqual([]);
  });

  test("resumes after a closed tab: the passkey is not lost and is not created twice", async ({ page }) => {
    await authenticator(page, true);
    await standIns(page);
    await signIn(page, BASE);
    await createPasskey(page);
    await expect(page.getByRole("heading", { name: "Create the account on Stellar" })).toBeVisible();
    await page.goto(`${BASE}/app/passkey/new`);
    await expect(page.getByRole("heading", { name: "Create the account on Stellar" })).toBeVisible();
    await finishDeploy(page);
  });

  test("PASSKEY_UNAVAILABLE: says the browser can't do it and points to a wallet", async ({ page }) => {
    await standIns(page);
    await page.addInitScript(() => { navigator.credentials.create = () => Promise.reject(new DOMException("not supported", "NotSupportedError")); });
    await signIn(page, BASE);
    await createPasskey(page);
    await expect(page.getByRole("alert").filter({ hasText: "browser or device may not support passkeys" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Use my Stellar wallet instead" })).toHaveAttribute("href", "/app");
  });

  test("PASSKEY_REJECTED: a closed prompt creates nothing and can be retried", async ({ page }) => {
    await standIns(page);
    await page.addInitScript(() => { navigator.credentials.create = () => Promise.reject(new DOMException("closed", "NotAllowedError")); });
    await signIn(page, BASE);
    await createPasskey(page);
    await expect(page.getByRole("alert").filter({ hasText: "Nothing was created or sent" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create a passkey" })).toBeEnabled();
  });

  for (const [code, text] of [["BACKUP_REQUIRED", "Save the encrypted backup"], ["ACCOUNT_MISMATCH", "doesn't match the account"], ["RELAY_UNAVAILABLE", "pays the network fee"], ["RELAY_RATE_LIMITED", "busy or at its limit"]] as const) {
    test(`deploy failure ${code} is explained and can be retried`, async ({ page }) => {
      await authenticator(page, true);
      await standIns(page, { deployFails: code });
      await signIn(page, BASE);
      await createPasskey(page);
      await page.getByRole("button", { name: /Approve in your wallet and create the account/ }).click();
      await expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
      await expect(page.getByRole("button", { name: /Approve in your wallet and create the account/ })).toBeEnabled();
      await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toHaveCount(0);
    });
  }

  test("passkey session: add funds with the passkey, always via the relay, no wallet prompt, daily limit explained", async ({ page }) => {
    await accountReady(page, true);
    await page.getByRole("button", { name: "Go to your balance" }).click();
    await expect(page).toHaveURL(`${BASE}/app`);
    await expect(page.getByTestId("unlock-private").first()).toContainText("passkey account opens your private balance");
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("private-balances")).toBeVisible();
    // The account's own public balance, read through the SDK; the address is behind Details.
    await expect(page.getByTestId("passkey-public-balances")).toContainText("25");
    expect((await calls(page)).some((c) => /^connectPasskey:C[A-Z2-7]{55}$/.test(c))).toBe(true);
    expect(await calls(page)).not.toContain("connectSigner");

    await page.goto(`${BASE}/app/shield`);
    await page.locator("#shield-amount").last().fill("5");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Open private balance" }).click();
    await expect(page.getByRole("button", { name: "Approve with your passkey" })).toBeEnabled();
    await expect(page.getByTestId("passkey-limit")).toContainText("up to 100 EURC and 100 USDC a day");
    await expect(page.getByTestId("relay-note").last()).toHaveText(RELAY_NOTE);
    await expect(page.getByText("From your passkey account")).toBeVisible();
    await expect(page.getByText("Paid by StealthBridge on Testnet")).toBeVisible();
    await page.getByRole("button", { name: "Approve with your passkey" }).click();
    await expect(page.getByTestId("operation-progress")).toContainText("Approve with your passkey");
    await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
    expect(await calls(page)).toContain("shield:EURC:5");
  });

  test("passkey session: sends and withdrawals use the hidden-sender relay and offer no public fallback", async ({ page }) => {
    await accountReady(page, true);
    await page.goto(`${BASE}/app/send`);
    await page.locator("#recipient").last().fill("sbz1:" + "c".repeat(64) + ":" + "d".repeat(128));
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#amount").last().fill("1");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Hide my address")).toHaveCount(0);
    await page.getByRole("button", { name: "Open private balance" }).click();
    await page.getByRole("button", { name: /Approve and send privately/ }).click();
    await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
    expect(await calls(page)).toContain("send:hidden");

    await page.goto(`${BASE}/app/withdraw`);
    await page.getByRole("button", { name: "Open private balance" }).click();
    await page.locator("#withdraw-amount").last().fill("1");
    await recipientAnswers(page, true);
    await page.locator("#withdraw-to").last().fill(OTHER_ACCOUNT);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByTestId("passkey-relay-note")).toContainText("always submitted by the StealthBridge relay");
    await page.getByRole("button", { name: "Move to public balance" }).click();
    await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
    expect(await calls(page)).toContain("withdraw:hidden");
  });

  test("passkey session: a withdrawal asks where to every time and says when the address is linked", async ({ page }) => {
    const { guardian } = await accountReady(page, true);
    await page.goto(`${BASE}/app/withdraw`);
    await page.getByRole("button", { name: "Open private balance" }).click();
    const to = page.locator("#withdraw-to").last();
    const next = page.getByRole("button", { name: "Continue" });
    await page.locator("#withdraw-amount").last().fill("1");

    // Nothing is filled in, and a wrong address goes no further.
    await expect(to).toHaveValue("");
    await next.click();
    await expect(page.getByText("Enter the Stellar address to pay out to.")).toBeVisible();
    for (const bad of [OTHER_ACCOUNT.slice(0, -1) + "A", "C".repeat(56), "sbz1:" + "c".repeat(64)]) {
      await to.fill(bad);
      await next.click();
      await expect(page.getByText("Enter a Stellar account address. It starts with G.")).toBeVisible();
    }
    await recipientAnswers(page, false);
    await to.fill(OTHER_ACCOUNT);
    await next.click();
    await expect(page.getByText("This account isn't on Stellar Testnet yet.")).toBeVisible();

    // Another account: shown in full as public, with no note.
    await recipientAnswers(page, true);
    await page.reload();
    await page.getByRole("button", { name: "Open private balance" }).click();
    await page.locator("#withdraw-amount").last().fill("1");
    await to.fill(OTHER_ACCOUNT);
    await next.click();
    const row = page.locator(".sb-receipt-row", { hasText: OTHER_ACCOUNT });
    await expect(row).toContainText("Public");
    await expect(page.getByTestId("withdraw-link-note")).toHaveCount(0);

    // The recovery wallet: a note, and it can still be used.
    await page.getByRole("button", { name: "Back" }).click();
    await to.fill(guardian);
    await next.click();
    await expect(page.getByTestId("withdraw-link-note")).toContainText("people can connect this withdrawal to the deposits");
    await page.getByRole("button", { name: "Move to public balance" }).click();
    await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
    expect((await calls(page)).filter((c) => c.startsWith("withdraw-to:"))).toEqual([`withdraw-to:${guardian}`]);

    // The next withdrawal starts empty again.
    await page.reload();
    await expect(to).toHaveValue("");
  });

  test("passkey session: receiving says a passkey account can't publish to the key registry", async ({ page }) => {
    await accountReady(page, true);
    await page.goto(`${BASE}/app/receive`);
    await expect(page.getByTestId("passkey-receive")).toContainText("can't be listed");
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("shielded-address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn on private receiving" })).toHaveCount(0);
  });

  test("Settings: recovery replaces the passkey only after a key backup; the new passkey opens the account on another device", async ({ page }) => {
    const { chain, cdp, account } = await accountOnChain(page, true);
    const before = Buffer.from(chain.accounts.get(account)!.keyData);
    await page.goto(`${BASE}/app/settings/security`);
    const section = page.locator("#passkey").last();
    await expect(section).toContainText("Only add funds to your private balance, up to 100 EURC and 100 USDC a day");
    await section.getByRole("button", { name: "Replace the passkey with my recovery wallet" }).click();
    const replace = section.getByRole("button", { name: "Create a new passkey and replace" });
    await expect(replace).toBeDisabled();
    const dl = page.waitForEvent("download");
    await section.getByLabel("Passphrase for the backup file").fill(PASS);
    await section.getByRole("button", { name: /Encrypt and download/ }).click();
    const backup = await (await dl).path();
    await expect(replace).toBeEnabled();
    await replace.click();
    await expect(section.getByRole("status")).toContainText("Your passkey was replaced on Stellar");
    await expect(section).toContainText("Kept on this device only. Keep your backup file.");
    const after = Buffer.from(chain.accounts.get(account)!.keyData);
    expect(after.equals(before)).toBe(false);

    // This device goes on with the new passkey, as the same account.
    await page.goto(`${BASE}/app`);
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("private-balances")).toBeVisible();
    expect(await calls(page)).toEqual([`connectPasskey:${account}`, "rotated"]);

    // Another device, with only the new passkey: it names the account, and the keys come from the backup.
    await cdp.send("WebAuthn.removeCredential", { authenticatorId, credentialId: before.subarray(65).toString("base64") });
    await newDevice(page, cdp);
    await expect(page.getByRole("alert").filter({ hasText: "can't recreate your private keys on this device" })).toBeVisible();
    await openWithBackup(page, backup, "not the passphrase");
    await expect(page.getByRole("alert").filter({ hasText: "Wrong passphrase, or the backup file is damaged." })).toBeVisible();
    await openWithBackup(page, backup);
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    await page.getByText("Details", { exact: true }).click();
    await expect(page.getByText(account)).toBeVisible();
  });

  test("a separate recovery key: its file is required, the wallet isn't the guardian, and a reload asks for the file", async ({ page }) => {
    const chain = await fakeStellar(page);
    await page.exposeFunction("__chainAdd", (r: Parameters<typeof chain.add>[0]) => chain.add(r));
    await authenticator(page, true);
    await standIns(page);
    const wallet = await signIn(page, BASE);
    await page.goto(`${BASE}/app/passkey/new`);
    await expect(page.getByRole("radio", { name: /Use my connected wallet/ })).toBeChecked();
    await page.getByRole("radio", { name: /Use a separate recovery key/ }).check();
    const file = await saveRecoveryKey(page);
    await page.getByRole("button", { name: "Create a passkey" }).click();
    await expect(page.getByRole("button", { name: "Create the account" })).toBeEnabled();
    // The key is only in the file: after a reload the app has to be given it again.
    await page.reload();
    await expect(page.getByRole("button", { name: "Create the account" })).toHaveCount(0);
    await openRecoveryFile(page, file, "not the passphrase");
    await expect(page.getByTestId("open-recovery-key").getByRole("alert")).toBeVisible();
    await openRecoveryFile(page, file);
    await page.getByRole("button", { name: "Create the account" }).click();
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    const guardian = [...chain.accounts.values()][0]!.guardian;
    expect(guardian).toMatch(/^G[A-Z2-7]{55}$/);
    expect(guardian).not.toBe(wallet);
    await page.goto(`${BASE}/app/settings/security`);
    await expect(page.locator("#passkey").last()).toContainText("a separate recovery key in a file you saved");
    expect(await cspViolations(page)).toEqual([]);
  });

  test("no wallet: create with a passkey, sign in again, then lose the passkey and recover with the two files", async ({ page }) => {
    const chain = await fakeStellar(page);
    await page.exposeFunction("__chainAdd", (r: Parameters<typeof chain.add>[0]) => chain.add(r));
    const cdp = await authenticator(page, false);
    await standIns(page);
    await page.goto(`${BASE}/login`);
    await page.getByRole("link", { name: "Use only a passkey" }).click();
    await page.getByRole("button", { name: "Create a new account" }).click();
    const recoveryFile = await saveRecoveryKey(page);
    await page.getByRole("button", { name: "Create a passkey" }).click();
    // Signed in by the server with the passkey's own sign-in key; the rest of the setup follows.
    await expect(page).toHaveURL(`${BASE}/app/passkey/new`);
    const backup = await backupStep(page);
    await page.getByRole("button", { name: "Create the account" }).click();
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    const account = [...chain.accounts.keys()][0]!;
    const before = Buffer.from(chain.accounts.get(account)!.keyData);

    // Signed out: the passkey signs back in on this device.
    await page.context().clearCookies();
    await page.goto(`${BASE}/login/passkey`);
    await page.getByRole("button", { name: "Sign in with my passkey" }).click();
    await expect(page).toHaveURL(`${BASE}/app`);
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("private-balances")).toBeVisible();
    expect(await calls(page)).toContain(`connectPasskey:${account}`);

    // A new device without the passkey.
    await page.context().clearCookies();
    await page.goto("about:blank");
    await cdp.send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "indexeddb,local_storage,cache_storage" });
    await cdp.send("WebAuthn.clearCredentials", { authenticatorId });
    await page.goto(`${BASE}/recovery`);
    await openRecoveryFile(page, recoveryFile);
    await page.getByLabel("Private key backup file").setInputFiles(backup);
    await page.getByLabel("Backup passphrase").fill(PASS);
    await page.getByRole("button", { name: "Create a new passkey and recover" }).click();
    await expect(page).toHaveURL(`${BASE}/app`);
    expect(Buffer.from(chain.accounts.get(account)!.keyData).equals(before)).toBe(false);
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("private-balances")).toBeVisible();
    expect(await calls(page)).toContain(`connectPasskey:${account}`);
    expect(await cspViolations(page)).toEqual([]);
  });

  test("Settings: without an account on this device it points to creating or opening one", async ({ page }) => {
    await standIns(page);
    await signIn(page, BASE);
    await page.goto(`${BASE}/app/settings/security`);
    await expect(page.locator("#passkey").last().getByRole("link", { name: /Create or open a passkey account/ })).toHaveAttribute("href", "/app/passkey/new");
  });

  test("a new device: a passkey that gives the keys needs no backup, whichever wallet is signed in", async ({ page }) => {
    const { cdp, account } = await accountOnChain(page, true);
    await newDevice(page, cdp);
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    await page.getByText("Details", { exact: true }).click();
    await expect(page.getByText(account)).toBeVisible();
    // Another wallet signs in: holding the passkey is what makes the account theirs, and Settings says the wallet can't replace it.
    await signIn(page, BASE);
    await newDevice(page, cdp);
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    await page.goto(`${BASE}/app/settings/security`);
    await expect(page.locator("#passkey").last()).toContainText("Not the wallet you signed in with");
  });

  test("a new device without PRF opens the account with the backup file", async ({ page }) => {
    const { cdp, account, backup } = await accountOnChain(page, false);
    await newDevice(page, cdp);
    await expect(page.getByRole("alert").filter({ hasText: "Open the account with your backup file instead" })).toBeVisible();
    await page.getByRole("button", { name: "Open my account" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose your backup file." })).toBeVisible();
    await openWithBackup(page, backup!);
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
    await page.getByText("Details", { exact: true }).click();
    await expect(page.getByText(account)).toBeVisible();
    expect(await cspViolations(page)).toEqual([]);
  });

  test("a passkey whose account isn't on Stellar asks for the account's address", async ({ page }) => {
    const { chain, cdp, account, backup } = await accountOnChain(page, false);
    const held = chain.accounts.get(account)!;
    chain.accounts.delete(account);
    await newDevice(page, cdp);
    await expect(page.getByRole("alert").filter({ hasText: "couldn't find an account for this passkey" })).toBeVisible();
    await openWithBackup(page, backup!);
    await expect(page.getByRole("alert").filter({ hasText: "Enter the account's address" })).toBeVisible();
    chain.accounts.set(account, held);
    await page.getByLabel("Account address").fill(account);
    await page.getByRole("button", { name: "Open my account" }).click();
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
  });

  test("a passkey replaced in an older version of the app keeps working", async ({ page }) => {
    const { chain, account } = await accountOnChain(page, true);
    // What the app stored by itself before SDK 0.4.0, and the account holding that passkey.
    const point = "04" + "11".repeat(64), credentialId = Buffer.alloc(32, 7).toString("base64url");
    chain.add({ address: account, guardian: chain.accounts.get(account)!.guardian, publicKey: point, credentialId });
    const key = `sb:passkey-rotated:${account}`;
    await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [key, JSON.stringify({ credentialId, publicKey: point })]);
    for (let visit = 0; visit < 2; visit++) {
      await page.goto(`${BASE}/app`);
      await page.getByRole("button", { name: "Open private balance" }).first().click();
      await expect(page.getByTestId("private-balances")).toBeVisible();
      expect(await calls(page)).toEqual([`connectPasskey:${account}`, "rotated"]);
      expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
    }
  });
});
