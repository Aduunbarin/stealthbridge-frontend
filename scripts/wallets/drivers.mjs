// Per-wallet drivers for wallet-e2e.mjs: onboarding a disposable account into
// the extension, and approving the extension's own popups.

const APPROVE = /^\s*(Connect|Allow|Approve|Confirm|Sign|Sign in|Sign message|Sign transaction|Continue|Accept|Yes)\s*$/i;

/** Clicks through one extension popup until it closes: password if locked, then its approve button. */
async function approveLoop(p, { password, passwordSelector }) {
  for (let i = 0; i < 30 && !p.isClosed(); i++) {
    await p.waitForTimeout(800).catch(() => {});
    if (p.isClosed()) return;
    const pw = p.locator(passwordSelector);
    if (await pw.first().isVisible().catch(() => false)) {
      await pw.first().fill(password);
      // The submit button next to the password field: the last visible Unlock/Confirm/Continue.
      const submit = p.locator("button:visible").filter({ hasText: /^\s*(Unlock|Log in|Login|Continue|Confirm)\s*$/i });
      await submit.last().click().catch(() => {});
      await p.waitForTimeout(1500).catch(() => {});
      continue;
    }
    const buttons = p.locator("button").filter({ hasText: APPROVE });
    const n = await buttons.count().catch(() => 0);
    if (process.env.DEBUG_POPUPS) console.log(`  [debug] ${p.url()} approve candidates ${n}: ${(await p.locator("button").allInnerTexts().catch(() => [])).join("|")}`);
    for (let j = n - 1; j >= 0; j--) {
      const b = buttons.nth(j);
      if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) {
        console.log(`  [wallet] ${(await b.innerText()).trim()}`);
        await b.click().catch(() => {});
        break;
      }
    }
  }
}

export const WALLETS = {
  varial: {
    pickerName: "Varial",
    async onboard({ ctx, sw, extId, mnemonic, password }) {
      const p = await ctx.newPage();
      await p.goto(`chrome-extension://${extId}/index.html`);
      await p.getByRole("button", { name: "Import wallet" }).click();
      await p.locator("#new-password-input").fill(password);
      await p.locator("#confirm-password-input").fill(password);
      await p.locator("#termsOfUse-input").check({ force: true });
      await p.getByRole("button", { name: "Confirm" }).click();
      const words = mnemonic.split(" ");
      for (let i = 0; i < words.length; i++) await p.locator(`#MnemonicPhrase-${i + 1}`).fill(words[i]);
      await p.getByRole("button", { name: "Import" }).click();
      await p.waitForURL(/recover-account-success/, { timeout: 60_000 });
      // Same as choosing "Test Net" in the wallet's network menu: the stored network selection.
      await sw.evaluate(async () => {
        const { networksList } = await chrome.storage.local.get("networksList");
        const testnet = (networksList ?? []).find((n) => n.network === "TESTNET");
        if (!testnet) throw new Error("Varial has no TESTNET entry");
        await chrome.storage.local.set({ network: testnet });
      });
      await p.close();
    },
    approve: (p, { password }) => approveLoop(p, { password, passwordSelector: "#password-input" }),
  },
  xbull: {
    pickerName: "xBull",
    async onboard({ ctx, extId, mnemonic, password }) {
      const p = await ctx.newPage();
      await p.goto(`chrome-extension://${extId}/index.html#/create-account`);
      await p.getByRole("button", { name: "Import Mnemonic phrase" }).click();
      await p.locator("input[type=password]").first().fill(password);
      await p.getByRole("button", { name: "Continue" }).click();
      for (const w of mnemonic.split(" ")) {
        await p.getByPlaceholder("Write and add word by word").fill(w);
        await p.getByRole("button", { name: "Add" }).click();
      }
      await p.getByPlaceholder("Type again your password").fill(password);
      await p.getByRole("button", { name: "Confirm" }).click();
      await p.waitForURL(/#\/wallet/, { timeout: 60_000 });
      // The wallet's own network switch (Account & Horizon → Network Node).
      await p.getByRole("button", { name: /Main Network/ }).click();
      await p.locator("nz-select").first().click();
      await p.locator("nz-option-item").filter({ hasText: "Testnet Network" }).click();
      await p.getByRole("button", { name: /Testnet/ }).first().waitFor({ timeout: 15_000 });
      await p.close();
    },
    approve: (p, { password }) => approveLoop(p, { password, passwordSelector: "input[type=password]" }),
  },
};
