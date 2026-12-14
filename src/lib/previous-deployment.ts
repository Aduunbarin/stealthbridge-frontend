/**
 * The previous Stellar Private Payments deployment, for after upstream
 * redeploys the Testnet pools (e.g. for a new trusted-setup ceremony). Users
 * may still hold notes there; the SDK reads it (`balances().previous`) and
 * moves funds to the current pool (`moveToCurrentPool`).
 *
 * The file `src/lib/spp/previous-deployment.testnet.json` is `null` until a
 * redeploy happens. Then it holds the lock's `previousDeployments` entry
 * (stealthbridge-contracts/integrations/privacy-dependency-lock.v2.json,
 * schema 3: commit, ledger, why it was retired, our own pools) plus the
 * upstream deployments.json the app used until then. No real redeploy exists
 * yet: nothing here has run against one.
 */
import type { PreviousDeploymentConfig } from "@stealthbridge/sdk/private";

type UpstreamManifest = PreviousDeploymentConfig["deployment"];

/** A StealthBridge pool as the lock records it (`stealthbridgePools.contracts[]`). */
export interface LockPool {
  role: "pool";
  /** "CODE:ISSUER" */
  asset: string;
  id: string;
  tokenContractId: string;
  deploymentLedger: number;
  policy: string;
}

export interface PreviousDeploymentFile {
  deploymentCommit: string;
  deploymentLedger: number;
  retiredBecause: string;
  /** Upstream's deployments.json at `deploymentCommit`. */
  upstreamDeployment: UpstreamManifest;
  /** StealthBridge's pools in that deployment (USDC), as in the lock. */
  stealthbridgePools: LockPool[];
  /**
   * Where that deployment's circuits and circuits.json are served, when its
   * verifier needs other proving keys than the current release (a new
   * ceremony). Default: the current circuits.
   */
  circuitsPath?: string;
}

export interface PreviousDeployment {
  retiredBecause: string;
  config: PreviousDeploymentConfig;
}

const fail = (why: string): never => { throw new Error(`previous-deployment.testnet.json: ${why}`); };

/**
 * The SDK's `previousDeployment` from the file, or null when there is none.
 * EURC is upstream's plain EURC pool in the old manifest; USDC is our pool
 * from the lock entry. Throws on a file that isn't a Testnet deployment.
 */
export function previousDeploymentFrom(file: PreviousDeploymentFile | null): PreviousDeployment | null {
  if (file === null) return null;
  if (!/^[0-9a-f]{40}$/.test(file.deploymentCommit ?? "")) fail("deploymentCommit must be the upstream commit");
  if (!Number.isInteger(file.deploymentLedger)) fail("deploymentLedger must be a ledger number");
  if (typeof file.retiredBecause !== "string" || file.retiredBecause.length <= 10) fail("say why the deployment was retired");
  const m = file.upstreamDeployment;
  if (m?.network !== "testnet") fail("only a Testnet deployment");
  const pools = [...m.pools];
  for (const p of file.stealthbridgePools ?? []) {
    const [code, issuer] = p.asset.split(":");
    if (p.role !== "pool" || !code || !issuer) fail(`bad pool ${p.id}`);
    if (!pools.some((x) => x.poolContractId === p.id)) {
      pools.push({ poolContractId: p.id, tokenContractId: p.tokenContractId, deploymentLedger: p.deploymentLedger, enabled: true,
        policyFlags: [p.policy], asset: { kind: "classic", code, issuer } } as UpstreamManifest["pools"][number]);
    }
  }
  const plain = (code: string) => pools.find((p) => p.asset.kind === "classic" && p.asset.code === code && !("gvkMode" in p))?.poolContractId;
  const eurc = plain("EURC");
  const usdc = file.stealthbridgePools?.find((p) => p.asset.startsWith("USDC:"))?.id;
  const wanted = new Set([eurc, usdc].filter(Boolean));
  return {
    retiredBecause: file.retiredBecause,
    config: {
      deployment: { ...m, pools: pools.filter((p) => wanted.has(p.poolContractId)) },
      pools: { ...(eurc ? { EURC: eurc } : {}), ...(usdc ? { USDC: usdc } : {}) },
      ...(file.circuitsPath ? { circuitsBaseUrl: `${file.circuitsPath.replace(/\/$/, "")}/` } : {}),
    },
  };
}
