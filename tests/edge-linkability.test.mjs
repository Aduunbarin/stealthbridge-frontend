import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesRecentDeposit, RECENT_DEPOSIT_WINDOW_MS } from "../src/lib/edge-linkability.ts";

const now = Date.parse("2026-12-01T12:00:00Z");
const receipt = (overrides = {}) => ({
  kind: "shield", asset: "EURC", amount: "100", confirmedAt: new Date(now - 60_000).toISOString(),
  ...overrides,
});
const matches = (amount, receipts = [receipt()], asset = "EURC") =>
  matchesRecentDeposit(receipts, asset, amount, now);

test("flags exact and near amounts in the same asset, inclusive at five percent", () => {
  for (const amount of ["100", "100.0000001", "95", "105"]) assert.equal(matches(amount), true);
  for (const amount of ["94.9999999", "105.0000001", "90"]) assert.equal(matches(amount), false);
});

test("ignores old, future, invalid, other-asset and non-shield receipts", () => {
  for (const r of [
    receipt({ confirmedAt: new Date(now - RECENT_DEPOSIT_WINDOW_MS - 1).toISOString() }),
    receipt({ confirmedAt: new Date(now + 1).toISOString() }),
    receipt({ confirmedAt: "invalid" }),
    receipt({ asset: "USDC" }),
    receipt({ kind: "withdraw" }),
    receipt({ kind: "private-receive" }),
    receipt({ amount: "not a decimal" }),
  ]) assert.equal(matches("100", [r]), false);
});

test("the exact time boundary and the smallest Stellar amount work", () => {
  assert.equal(matches("100", [receipt({ confirmedAt: new Date(now - RECENT_DEPOSIT_WINDOW_MS).toISOString() })]), true);
  assert.equal(matches("0.0000001", [receipt({ amount: "0.0000001" })]), true);
  assert.equal(matches("0.0000002", [receipt({ amount: "0.0000001" })]), false);
});

test("empty or invalid inputs cannot produce a misleading match", () => {
  for (const amount of ["", "0", "-100", "1e2", "100.00000001"]) assert.equal(matches(amount), false);
  assert.equal(matches("100", []), false);
  assert.equal(matchesRecentDeposit([receipt()], "EURC", "100", NaN), false);
});

test("any matching local deposit is sufficient; receipts are not mutated", () => {
  const receipts = Object.freeze([Object.freeze(receipt({ amount: "20" })), Object.freeze(receipt())]);
  assert.equal(matches("100", receipts), true);
});
