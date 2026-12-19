import { RELAY_NOTE } from "../../src/lib/relay-note";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { signIn } from "./instruction-auth-helper";

/**
 * Passkey accounts in a real Chromium with its virtual WebAuthn authenticator
 * (CDP WebAuthn.addVirtualAuthenticator). The real SDK creates the passkey
 * (with and without the PRF extension), stores the account record and makes
 * the key backup. Two things are stand-ins on the local test server only:
 * the on-chain deployment / rotation / restore (no Testnet writes in tests)
 * and the private payments client (as in private-payments.spec.ts).
 *
 * A browser accepts no RP ID of 127.0.0.1, so these tests run on `localhost`;
 * the app uses the SDK profile's RP ID everywhere else.
 */
const BASE = "http://localhost:3199";

async function authenticator(page: Page, prf: boolean): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf },
  });
  return cdp;
}

/** Stand-ins: deployment/rotation/restore (no chain here) and the private client. */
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
        return { address: record.address, txHash: "ab".repeat(32), ledger: 6_100_000 };
      },
      async rotate() { w.__calls.push("rotate"); return "cd".repeat(32); },
    };
    const receipts: unknown[] = [];
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let account = "";
    w.__stealthbridgePrivateClient = {
      network: "testnet",
      async connectPasskey(a: { address: string }) { account = a.address; w.__calls.push(`connectPasskey:${a.address}`); return { walletId: "passkey", walletName: "Passkey account", address: a.address, signMessage: false, signAuthEntry: true, keySource: "passkey-prf", hardware: false }; },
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
      async withdraw(_to: string, asset: string, amount: string, o: { hideSender?: boolean } = {}) {
        w.__calls.push(o.hideSender ? "withdraw:hidden" : "withdraw:own");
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

async function backupStep(page: Page) {
  await expect(page.getByTestId("backup-why")).toBeVisible();
  const dl = page.waitForEvent("download");
  await page.getByLabel("Passphrase for the backup file").fill("a long passphrase 123");
  await page.getByRole("button", { name: /Encrypt and download/ }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^stealthbridge-keys-.*\.json$/);
  await page.getByRole("button", { name: "Continue" }).click();
}

/** A finished passkey account on `localhost`, ready to use in passkey mode. */
async function accountReady(page: Page, prf: boolean) {
  await authenticator(page, prf);
  await standIns(page);
  await signIn(page, BASE);
  await createPasskey(page);
  if (!prf) await backupStep(page);
  await finishDeploy(page);
}

test.describe("account relay route (session, origin, body limits)", () => {
  const route = "/api/account/smart-accounts/oz/relay";
  const ok = { func: "AAAAAw==", auth: ["AAAAAQ=="] };

  test("no session is refused with 401, and nothing is forwarded", async ({ request }) => {
    const res = await request.post(route, { data: ok, headers: { origin: "http://127.0.0.1:3199" } });
    expect(res.status()).toBe(401);
    expect(await res.json()).toMatchObject({ success: false, errorCode: "SESSION_REQUIRED" });
  });

  test("with a session: cross-origin is refused, bodies are checked and bounded, the route is POST only", async ({ page }) => {
    await signIn(page);
    const origin = "http://127.0.0.1:3199";
    const cross = await page.request.post(route, { data: ok, headers: { origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    expect((await cross.json()).errorCode).toBe("ORIGIN_REJECTED");
    const noOrigin = await page.request.post(route, { data: ok });
    expect([400, 403]).toContain(noOrigin.status());
    for (const bad of [{ ...ok, xdr: "AAAA" }, { func: ok.func, auth: [] }, { func: "<script>", auth: ok.auth }, { func: "A".repeat(70_000), auth: ok.auth }]) {
      const res = await page.request.post(route, { data: bad, headers: { origin } });
      expect(res.status()).toBe(400);
      expect((await res.json()).errorCode).toBe("INVALID_REQUEST");
    }
    const oversized = await page.request.post(route, { data: { func: ok.func, auth: Array(9).fill("A".repeat(60_000)) }, headers: { origin } });
    expect(oversized.status()).toBe(400);
    const notJson = await page.request.post(route, { data: "not json", headers: { origin, "content-type": "text/plain" } });
    expect(notJson.status()).toBe(400);
    expect((await page.request.get(route)).status()).toBe(405);
    // A valid body on a server without the relay secret (this one) is not forwarded anywhere.
    const valid = await page.request.post(route, { data: ok, headers: { origin } });
    expect(valid.status()).toBe(503);
    expect((await valid.json()).errorCode).toBe("RELAY_NOT_CONFIGURED");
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
    await expect(page.getByTestId("passkey-relay-note")).toContainText("always submitted by the StealthBridge relay");
    await page.locator("#withdraw-amount").last().fill("1");
    await page.getByRole("button", { name: "Move to public balance" }).click();
    await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
    expect(await calls(page)).toContain("withdraw:hidden");
  });

  test("passkey session: receiving says a passkey account can't publish to the key registry", async ({ page }) => {
    await accountReady(page, true);
    await page.goto(`${BASE}/app/receive`);
    await expect(page.getByTestId("passkey-receive")).toContainText("can't be listed");
    await page.getByRole("button", { name: "Open private balance" }).first().click();
    await expect(page.getByTestId("shielded-address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn on private receiving" })).toHaveCount(0);
  });

  test("Settings: recovery replaces the passkey only after a key backup, and the wallet approves it", async ({ page }) => {
    await accountReady(page, true);
    await page.goto(`${BASE}/app/settings/security`);
    const section = page.locator("#passkey").last();
    await expect(section).toContainText("Only add funds to your private balance, up to 100 EURC and 100 USDC a day");
    await section.getByRole("button", { name: "Replace the passkey with my recovery wallet" }).click();
    const replace = section.getByRole("button", { name: "Create a new passkey and replace" });
    await expect(replace).toBeDisabled();
    const dl = page.waitForEvent("download");
    await section.getByLabel("Passphrase for the backup file").fill("a long passphrase 123");
    await section.getByRole("button", { name: /Encrypt and download/ }).click();
    await dl;
    await expect(replace).toBeEnabled();
    await replace.click();
    await expect(section.getByRole("status")).toContainText("Your passkey was replaced on Stellar");
    expect(await calls(page)).toContain("rotate");
  });

  test("Settings: without an account on this device it points to creating or opening one", async ({ page }) => {
    await standIns(page);
    await signIn(page, BASE);
    await page.goto(`${BASE}/app/settings/security`);
    await expect(page.locator("#passkey").last().getByRole("link", { name: /Create or open a passkey account/ })).toHaveAttribute("href", "/app/passkey/new");
  });

  test("a new device restores the account with its passkey; another wallet's account is refused", async ({ page }) => {
    await authenticator(page, true);
    await standIns(page);
    let guardian = "";
    await signIn(page, BASE).then((a) => { guardian = a; });
    const restore = (g: string) => page.addInitScript(({ g }) => {
      (window as unknown as { __stealthbridgePasskey: { restore: () => Promise<unknown> } }).__stealthbridgePasskey.restore = async () => ({
        guardian: g, address: "C" + "A".repeat(55),
        record: { version: 1, address: "C" + "A".repeat(55), guardian: g, keySource: "passkey-prf" },
      });
    }, { g });
    await restore("G" + "B".repeat(55));
    await page.goto(`${BASE}/app/passkey/new`);
    await page.getByRole("button", { name: "I already have a passkey account" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "doesn't match the account" })).toBeVisible();
    expect(guardian).toMatch(/^G/);
    await restore(guardian);
    await page.goto(`${BASE}/app/passkey/new`);
    await page.getByRole("button", { name: "I already have a passkey account" }).click();
    await expect(page.getByRole("heading", { name: /Your passkey account is ready/ })).toBeVisible();
  });
});
