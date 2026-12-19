import { test } from "node:test";
import assert from "node:assert/strict";
import { blockingAdvisories, evaluate } from "../scripts/audit-gate.mjs";

const advisory = (id, severity, name) => ({ url: `https://github.com/advisories/${id}`, severity, name, title: `${name} bug` });
const report = (...via) => ({ metadata: {}, vulnerabilities: { pkg: { via }, parent: { via: ["pkg"] } } });
const HIGH = advisory("GHSA-aaaa-bbbb-cccc", "high", "ws");
const ok = { id: "GHSA-aaaa-bbbb-cccc", reason: "server side only", expires: "2027-01-31" };
const TODAY = "2026-12-18";

test("a high or critical advisory fails the gate; lower ones do not", () => {
  assert.equal(evaluate(report(HIGH), [], TODAY).length, 1);
  assert.equal(evaluate(report(advisory("GHSA-x", "critical", "a")), [], TODAY).length, 1);
  assert.deepEqual(evaluate(report(advisory("GHSA-y", "moderate", "b")), [], TODAY), []);
  assert.deepEqual(evaluate(report(), [], TODAY), []);
});

test("one advisory reached through several packages is reported once", () => {
  assert.equal(blockingAdvisories({ metadata: {}, vulnerabilities: { a: { via: [HIGH] }, b: { via: [HIGH, "a"] } } }).length, 1);
});

test("an exception needs the exact id, a reason and a date that has not passed", () => {
  assert.deepEqual(evaluate(report(HIGH), [ok], TODAY), []);
  assert.deepEqual(evaluate(report(HIGH), [{ ...ok, expires: TODAY }], TODAY), []);
  assert.equal(evaluate(report(HIGH), [{ ...ok, id: "GHSA-other" }], TODAY).length, 1);
  assert.match(evaluate(report(HIGH), [{ ...ok, expires: "2026-12-17" }], TODAY)[0], /expired/);
  assert.match(evaluate(report(HIGH), [{ ...ok, reason: " " }], TODAY)[0], /reason/);
  assert.match(evaluate(report(HIGH), [{ ...ok, expires: undefined }], TODAY)[0], /expires/);
});

test("a failed audit is not a pass", () => {
  assert.throws(() => evaluate({ error: { code: "ENOTFOUND" } }), /not an npm audit report/);
});
