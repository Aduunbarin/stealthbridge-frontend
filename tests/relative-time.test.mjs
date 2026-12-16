import { test } from "node:test";
import assert from "node:assert/strict";
import { updatedLabel, localTime } from "../src/lib/relative-time.ts";

test("balance freshness is relative time, and nothing while fresh", () => {
  const t = 1_800_000_000_000;
  assert.equal(updatedLabel(t, t + 59_000), null);
  assert.equal(updatedLabel(t, t + 5 * 60_000), "Updated 5 min ago");
  assert.equal(updatedLabel(t, t + 3 * 3_600_000), "Updated 3 h ago");
  assert.equal(updatedLabel(t, t + 86_400_000), "Updated 1 day ago");
  assert.equal(updatedLabel(t, t + 3 * 86_400_000), "Updated 3 days ago");
});

test("confirmation time is a local time of day, never a ledger number", () => {
  assert.match(localTime("2026-12-16T12:04:00Z"), /\d{1,2}[:.]\d{2}/);
  assert.equal(localTime("nonsense"), "");
});
