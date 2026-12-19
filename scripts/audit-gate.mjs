// Fails on a high or critical npm advisory in the production dependencies.
//   node scripts/audit-gate.mjs            runs `npm audit --omit=dev`
//   node scripts/audit-gate.mjs report.json  reads a saved `npm audit --json`
// `npm audit` can't record why an advisory is accepted, so exceptions live in
// audit-exceptions.json: [{ "id": "GHSA-…", "reason": "…", "expires": "YYYY-MM-DD" }].
// An expired exception, or one without a reason, fails the gate too.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const BLOCKING = new Set(["high", "critical"]);

/** The blocking advisories of an `npm audit --json` report, one entry per advisory. */
export function blockingAdvisories(report) {
  if (!report?.vulnerabilities || !report.metadata) throw new Error("not an npm audit report (registry unreachable?)");
  const found = new Map();
  for (const { via } of Object.values(report.vulnerabilities)) {
    for (const a of via) {
      // A string names another vulnerable package, which has its own entry.
      if (typeof a === "string" || !BLOCKING.has(a.severity)) continue;
      const id = a.url.split("/").pop();
      found.set(id, { id, severity: a.severity, package: a.name, title: a.title });
    }
  }
  return [...found.values()];
}

/** Problems that fail the gate; empty when it passes. */
export function evaluate(report, exceptions = [], today = new Date().toISOString().slice(0, 10)) {
  const problems = [];
  const accepted = new Set();
  for (const e of exceptions) {
    if (!e.id || !e.reason?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(e.expires ?? "")) {
      problems.push(`exception ${e.id ?? "(no id)"} needs an id, a reason and an expires date`);
    } else if (e.expires < today) {
      problems.push(`exception ${e.id} expired on ${e.expires}: ${e.reason}`);
    } else accepted.add(e.id);
  }
  for (const a of blockingAdvisories(report)) {
    if (!accepted.has(a.id)) problems.push(`${a.severity} ${a.package}: ${a.title} (${a.id})`);
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const saved = process.argv[2];
  const json = saved
    ? readFileSync(saved, "utf8")
    : spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout;
  const exceptions = existsSync("audit-exceptions.json") ? JSON.parse(readFileSync("audit-exceptions.json", "utf8")) : [];
  let problems;
  try {
    problems = evaluate(JSON.parse(json), exceptions);
  } catch (error) {
    problems = [`audit did not run: ${error.message}`];
  }
  for (const p of problems) console.error(`FAIL ${p}`);
  if (problems.length) process.exit(1);
  console.log(`audit gate passed (${exceptions.length} exceptions)`);
}
