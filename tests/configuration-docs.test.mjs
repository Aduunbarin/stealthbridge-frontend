import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const files = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|mjs)$/.test(n) ? [p] : []; });

test("README documents every environment variable the frontend reads, and no removed flag", () => {
  const readme = readFileSync("README.md", "utf8");
  const used = new Set();
  for (const p of [...files("src"), ...files("scripts")]) for (const m of readFileSync(p, "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) used.add(m[1]);
  assert.ok(used.has("STEALTHBRIDGE_API_URL"));
  for (const name of used) assert.ok(readme.includes("`" + name + "`"), `README is missing ${name}`);
  assert.doesNotMatch(readme, /STEALTHBRIDGE_[A-Z_]*_ENABLED|STEALTHBRIDGE_SITE_MODE/);
  assert.doesNotMatch(readFileSync(".env.example", "utf8"), /_ENABLED|SITE_MODE/);
});
