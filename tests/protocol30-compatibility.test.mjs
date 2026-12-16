import {test} from "node:test";
import assert from "node:assert/strict";
import {
 canonicalMuxedAccountAddress,
 canonicalMuxedContractAddress,
 canonicalStellarAccountAddress,
 parseStellarAddress,
} from "../src/lib/stellar-address.ts";
import {validClassicRecipientPresence,currentClassicRecipient} from "../src/lib/classic-recipient-presence.ts";

const G = "GC3YRVLB7IN7SNUYVWFUC6OD3QWJXCUZ4HOBNIPVGY7BZDVOYMDNX5TN";
const C = "CDS6HBE6YJSZTRG3VR2HLCNHWJZMKB43BLFFEHEH3Z76WXAF46LW7JOB";
const M = "MC3YRVLB7IN7SNUYVWFUC6OD3QWJXCUZ4HOBNIPVGY7BZDVOYMDNWAAAAAAAAAAAAGDYO";
const W = "WDS6HBE6YJSZTRG3VR2HLCNHWJZMKB43BLFFEHEH3Z76WXAF46LW6AAAAAAAAAAAFKW6A";
const W_BAD_BIT = "WDS6HBE6YJSZTRG3VR2HLCNHWJZMKB43BLFFEHEH3Z76WXAF46LW6AAAAAAAAAAAFKW6B";
const M_BAD_BIT = "MAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB6EJCCD2H32MBCWAGR";

test("frontend StrKey parser handles G, C, M and CAP-84 W and rejects non-canonical trailing bits", () => {
 assert.deepEqual(parseStellarAddress(G), { address: G, kind: "classic", baseAddress: G, muxedId: null });
 assert.deepEqual(parseStellarAddress(C), { address: C, kind: "contract", baseAddress: C, muxedId: null });
 assert.deepEqual(parseStellarAddress(M), { address: M, kind: "muxed-classic", baseAddress: G, muxedId: "1" });
 assert.deepEqual(parseStellarAddress(W), { address: W, kind: "muxed-contract", baseAddress: C, muxedId: "42" });

 for (const bad of [W_BAD_BIT, M_BAD_BIT, "S" + G.slice(1), "W" + C.slice(1), "M" + G.slice(1)]) {
  assert.equal(parseStellarAddress(bad), null, bad);
  assert.equal(canonicalMuxedAccountAddress(bad), null, bad);
  assert.equal(canonicalMuxedContractAddress(bad), null, bad);
 }
 assert.equal(canonicalStellarAccountAddress(M), null);
 assert.equal(canonicalStellarAccountAddress(W), null);
});

test("frontend presence validator accepts canonical M recipients cleanly", () => {
 const now = 1800000000;
 const mPresence = {
  schema_version: 1, network: "testnet", source: "stellar-horizon/account-presence",
  address: M, observed_at_unix: now, classic_account_found: true,
  ownership_verified: false, asset_acceptance_verified: false, payment_execution_enabled: false
 };
 assert.equal(validClassicRecipientPresence(mPresence, M, now), true);
 assert.equal(currentClassicRecipient(mPresence, M, now), true);
});
