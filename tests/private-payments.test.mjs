// The app's wiring of @stealthbridge/sdk/private: same pools, same isolation
// header and same upstream pin as the SDK, and only the verified circuits served.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const sdk = await import("@stealthbridge/sdk/private");
const pkg = JSON.parse(await read("package.json"));
const deployment = JSON.parse(await read("src/lib/spp/deployments.testnet.json"));

test("the upstream client version is the one the SDK is pinned to", () => {
  assert.equal(pkg.dependencies["stellar-private-payments"], sdk.UPSTREAM_PIN.version);
  // Until 0.5.0 is released the app may pin one exact 0.5.0 beta (owner decision 2026-12-20). After that: a stable range only.
  assert.match(pkg.dependencies["@stealthbridge/sdk"], /^(\^\d+\.\d+\.\d+|0\.5\.0-beta\.\d+)$/, "a stable SDK range, or one exact 0.5.0 beta");
});

test("the vendored deployment is upstream's at the pinned commit, with the EURC pool", () => {
  assert.equal(deployment.network, "testnet");
  assert.equal(deployment.kdf_domain, "Nethermind");
  assert.ok(deployment.pools.some((p) => p.poolContractId === sdk.TESTNET_POOLS.EURC && p.enabled));
  const app = sdk.withStealthBridgePools(deployment);
  assert.ok(app.pools.some((p) => p.poolContractId === sdk.TESTNET_POOLS.USDC), "our USDC pool is added");
});

test("pages that prove send the SDK's isolation header, never COOP/COEP", async () => {
  const config = await read("next.config.ts");
  for (const [key, value] of Object.entries(sdk.PROVER_ISOLATION_HEADERS)) {
    assert.ok(config.includes(`key: "${key}", value: "${value}"`), `${key}: ${value}`);
  }
  assert.doesNotMatch(config, /Cross-Origin-(Opener|Embedder)-Policy/);
});

test("only the plain-pool circuits are served, each checked against circuits.json", async () => {
  const script = await read("scripts/spp-assets.mjs");
  assert.match(script, /CIRCUITS = \["policy_tx_2_2_B", "keyOwnership"\]/);
  assert.match(script, /circuits\.json says/);
  assert.equal(pkg.scripts.prebuild, "node scripts/spp-assets.mjs");
  assert.match(await read(".gitignore"), /^public\/spp\/$/m);
});

test("no screen still claims private payments are not open", async () => {
  for (const f of ["src/components/app/send-flow.tsx", "src/components/app/shield-flow.tsx", "src/components/app/dashboard.tsx", "src/components/settings/security.tsx", "src/components/settings/privacy.tsx", "src/components/app/receive.tsx"]) {
    assert.doesNotMatch(await read(f), /opens on Stellar Testnet soon|when private payments open|RailNotice/, f);
  }
});

test("every SDK error code has its own plain message", async () => {
  const dts = await readFile(new URL("../node_modules/@stealthbridge/sdk/dist/private/types.d.ts", import.meta.url), "utf8");
  const union = dts.slice(dts.indexOf("export type PrivateErrorCode ="), dts.indexOf(";", dts.indexOf("export type PrivateErrorCode =")));
  const codes = [...union.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
  assert.ok(codes.includes("HISTORY_UNAVAILABLE"), "SDK with the history error");
  const src = await read("src/lib/private-payments.ts");
  for (const code of codes) assert.match(src, new RegExp(`case "${code}": return `), code);
});

test("the history service URL is a build-time setting passed to the SDK", async () => {
  const src = await read("src/lib/private-payments.ts");
  assert.match(src, /process\.env\.NEXT_PUBLIC_STEALTHBRIDGE_BOOTNODE_URL/);
  assert.match(src, /bootnodeUrl: BOOTNODE_URL/);
});

test("Settings carries no network, feature-flag or history-service text", async () => {
  for (const f of ["account", "security", "privacy", "sessions", "settings-nav"]) {
    const src = await read(`src/components/settings/${f}.tsx`);
    assert.doesNotMatch(src, /BOOTNODE|history service|loadFeatureStatus|Fee sponsoring|Not configured/i, f);
  }
});

