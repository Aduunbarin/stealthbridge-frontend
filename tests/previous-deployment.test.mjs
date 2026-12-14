// The previous pool deployment after an upstream redeploy: none today, so
// production is unchanged; when set, a lock-style entry becomes the SDK's
// previousDeployment (upstream's plain EURC pool + our USDC pool).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { previousDeploymentFrom } from "../src/lib/previous-deployment.ts";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const today = JSON.parse(await read("src/lib/spp/deployments.testnet.json"));
const USDC_POOL = "CAUNYGM7IKHPSSORJ2Z5WJMN27PWDTCXVLOWJIS4PVS7UXX3CF27O2QC";
const entry = (over = {}) => ({
  deploymentCommit: "95f1e4590b3ef0bec5d836d2f51d2b47b42e290e", deploymentLedger: 6008353,
  retiredBecause: "upstream redeployed for its larger trusted-setup ceremony",
  upstreamDeployment: today,
  stealthbridgePools: [{ role: "pool", asset: "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", id: USDC_POOL,
    tokenContractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA", deploymentLedger: 6092041, policy: "blocklist" }],
  ...over,
});

test("no previous deployment is configured today", async () => {
  assert.equal(JSON.parse(await read("src/lib/spp/previous-deployment.testnet.json")), null);
  assert.equal(previousDeploymentFrom(null), null);
  const src = await read("src/lib/private-payments.ts");
  assert.match(src, /CURRENT_STORAGE_DIRECTORY: string \| undefined = undefined;/);
  assert.match(src, /\.\.\.\(previousDeployment \? \{ previousDeployment \} : \{\}\)/);
});

test("a lock-style entry becomes the SDK's previousDeployment with the EURC and USDC pools", () => {
  const p = previousDeploymentFrom(entry());
  const eurc = today.pools.find((x) => x.asset.code === "EURC" && !x.gvkMode).poolContractId;
  assert.deepEqual(p.config.pools, { EURC: eurc, USDC: USDC_POOL });
  assert.deepEqual(p.config.deployment.pools.map((x) => x.poolContractId).sort(), [eurc, USDC_POOL].sort());
  assert.equal(p.config.deployment.kdf_domain, "Nethermind");
  assert.equal(p.config.circuitsBaseUrl, undefined);
  assert.match(p.retiredBecause, /ceremony/);
  assert.equal(previousDeploymentFrom(entry({ circuitsPath: "/spp-previous/dist/circuits" })).config.circuitsBaseUrl, "/spp-previous/dist/circuits/");
  assert.equal(today.pools.length, 4, "the input manifest is not modified");
});

test("an entry that isn't a Testnet deployment, or doesn't say why it was retired, is refused", () => {
  assert.throws(() => previousDeploymentFrom(entry({ upstreamDeployment: { ...today, network: "mainnet" } })), /Testnet/);
  assert.throws(() => previousDeploymentFrom(entry({ retiredBecause: "" })), /retired/);
  assert.throws(() => previousDeploymentFrom(entry({ deploymentCommit: "main" })), /commit/);
});

test("the move flow states what is public at both steps before the wallet is asked", async () => {
  const src = await read("src/components/app/move-flow.tsx");
  assert.match(src, /the amount, your account and the time at both steps/);
  assert.match(src, /can link your balance in the previous pool to your balance in the updated pool/);
  assert.match(src, /is now in your public balance\. Nothing was lost\./);
});
