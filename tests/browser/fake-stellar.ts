import type { Page } from "@playwright/test";

/**
 * A Stellar RPC holding passkey accounts as the personal-passkey-v1 contract
 * stores them, answered from the test process, so the SDK's own restore and
 * rotation code runs in the browser with no Testnet writes. `rotate_passkey`
 * only works with the guardian's signed authorisation.
 */
export async function fakeStellar(page: Page) {
  const s = await import("@stealthbridge/sdk/passkey");
  const { StrKey } = await import("@stellar/stellar-sdk");
  const P = s.PERSONAL_PASSKEY_TESTNET;
  type Val = import("@stealthbridge/sdk/passkey").ScVal;
  const sym = (value: string): Val => ({ type: "symbol", value });
  const addr = (value: string): Val => ({ type: "address", value });
  const num = (value: number): Val => ({ type: "u32", value });
  const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const accounts = new Map<string, { guardian: string; keyData: Uint8Array }>();

  const profile = (a: { guardian: string; keyData: Uint8Array }): Val => ({ type: "map", value: [
    [sym("guardian"), addr(a.guardian)],
    [sym("passkey"), { type: "vec", value: [sym("External"), addr(P.webauthnVerifier), { type: "bytes", value: a.keyData }] }],
    [sym("pool_rules"), { type: "map", value: P.pools.map((p): [Val, Val] => [addr(p.pool), num(p.poolRule)]) }],
    [sym("recovery_rule"), num(P.recoveryRule)],
    [sym("token_rules"), { type: "map", value: P.pools.map((p): [Val, Val] => [addr(p.token), num(p.tokenRule)]) }],
  ] });

  /** `undefined` for anything else the app asks (pool health): answered as an RPC error. */
  function answer(method: string, params: { keys?: string[]; transaction?: string } = {}): unknown {
    if (method === "getLatestLedger") return { sequence: 1000 };
    if (method === "getTransaction") return { status: "SUCCESS", ledger: 1001 };
    if (method === "getLedgerEntries") {
      const key = Buffer.from(params.keys![0]!, "base64");
      if (key.readUInt32BE(0) === 0) // a Stellar account: its sequence number
        return { entries: [{ xdr: b64(Buffer.concat([u32(0), u32(0), key.subarray(8, 40), Buffer.alloc(7), Buffer.from([100]), Buffer.alloc(7), Buffer.from([55])])) }] };
      const id = key.subarray(8, 40);
      if (!accounts.has(StrKey.encodeContract(id))) return { entries: [] };
      return { entries: [{ xdr: b64(Buffer.concat([u32(6), u32(0), u32(1), id, u32(20), u32(1), u32(19), u32(0), Buffer.from(P.accountWasmHash, "hex")])) }] };
    }
    if (!params.transaction) return undefined;
    const env = s.readInvokeEnvelope(Buffer.from(params.transaction, "base64"));
    const func = env.func;
    if (func.kind !== "invoke") throw Error("unexpected host function");
    const account = accounts.get(func.call.contract);
    if (method === "simulateTransaction") {
      if (!account) return { latestLedger: 1000, error: "HostError: Error(Storage, MissingValue)" };
      if (func.call.fn === "profile") return { latestLedger: 1000, results: [{ xdr: b64(s.encodeScVal(profile(account))) }] };
      return { latestLedger: 1000, minResourceFee: "100", transactionData: "AAAAAA==", results: [{ xdr: "AAAAAQ==" }] };
    }
    if (method === "sendTransaction" && account && func.call.fn === "rotate_passkey" && env.source === account.guardian) {
      const guardian = env.auth.map((x) => s.decodeAuthEntry(x).credentials).find((c) => c.type === "address" && c.address === account.guardian);
      const key = func.call.args[0];
      if (guardian?.type === "address" && guardian.signature.type === "vec" && key?.type === "bytes") {
        account.keyData = new Uint8Array(key.value);
        return { status: "PENDING", hash: "ab".repeat(32) };
      }
    }
    return { status: "ERROR", hash: "ee".repeat(32) };
  }

  await page.route("https://soroban-testnet.stellar.org/**", async (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { id, method, params } = route.request().postDataJSON() as { id: number; method: string; params?: { keys?: string[]; transaction?: string } };
    const result = answer(method, params);
    await route.fulfill({ status: 200, headers: cors, json: { jsonrpc: "2.0", id, ...(result === undefined ? { error: { code: -32601, message: "not in this fake" } } : { result }) } });
  });
  return {
    accounts,
    add(r: { address: string; guardian: string; publicKey: string; credentialId: string }) {
      accounts.set(r.address, { guardian: r.guardian, keyData: Buffer.concat([Buffer.from(r.publicKey, "hex"), Buffer.from(r.credentialId, "base64url")]) });
    },
  };
}
