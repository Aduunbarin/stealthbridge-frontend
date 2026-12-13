// Disposable Testnet accounts for the real-wallet e2e: a fresh BIP-39 phrase,
// the SEP-5 account (m/44'/148'/0'), friendbot XLM, and test USDC/EURC bought
// on the Testnet DEX. Never use these for anything but Testnet tests.
import { createHmac } from "node:crypto";
import { generateMnemonic, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

export const HORIZON = "https://horizon-testnet.stellar.org";
export const PASSPHRASE = "Test SDF Network ; September 2015";
export const ASSETS = {
  USDC: new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"),
  EURC: new Asset("EURC", "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO"),
};

/** SLIP-10 ed25519, hardened path only (SEP-5). */
export function sep5Keypair(mnemonic, index = 0) {
  let I = createHmac("sha512", "ed25519 seed").update(mnemonicToSeedSync(mnemonic)).digest();
  for (const i of [44, 148, index]) {
    const data = Buffer.concat([Buffer.alloc(1), I.subarray(0, 32), Buffer.from([((i | 0x80000000) >>> 24) & 0xff, (i >>> 16) & 0xff, (i >>> 8) & 0xff, i & 0xff])]);
    I = createHmac("sha512", I.subarray(32)).update(data).digest();
  }
  return Keypair.fromRawEd25519Seed(I.subarray(0, 32));
}

export const newMnemonic = () => generateMnemonic(wordlist, 128);

const server = new Horizon.Server(HORIZON);

/** Friendbot XLM, trustlines, and `amount` of each asset bought with XLM on the Testnet DEX. */
export async function fund(kp, { assets = ["USDC"], amount = "3" } = {}) {
  const r = await fetch(`${HORIZON}/friendbot?addr=${kp.publicKey()}`);
  if (!r.ok && r.status !== 400) throw new Error(`friendbot ${r.status}`);
  const hashes = [];
  let account = await server.loadAccount(kp.publicKey());
  const tb = new TransactionBuilder(account, { fee: "1000", networkPassphrase: PASSPHRASE }).setTimeout(120);
  for (const a of assets) tb.addOperation(Operation.changeTrust({ asset: ASSETS[a] }));
  let tx = tb.build(); tx.sign(kp); hashes.push((await server.submitTransaction(tx)).hash);
  for (const a of assets) {
    const paths = await server.strictReceivePaths([Asset.native()], ASSETS[a], amount).call();
    if (!paths.records.length) throw new Error(`no DEX path XLM → ${a}`);
    const best = paths.records.sort((x, y) => Number(x.source_amount) - Number(y.source_amount))[0];
    account = await server.loadAccount(kp.publicKey());
    tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: PASSPHRASE }).setTimeout(120)
      .addOperation(Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(), sendMax: (Number(best.source_amount) * 1.2).toFixed(7), destination: kp.publicKey(),
        destAsset: ASSETS[a], destAmount: amount, path: best.path.map((p) => p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer)),
      })).build();
    tx.sign(kp); hashes.push((await server.submitTransaction(tx)).hash);
  }
  return hashes;
}
