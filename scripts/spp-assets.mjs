#!/usr/bin/env node
// Serves the pinned Stellar Private Payments browser client from our origin.
//
// The upstream package loads its WebAssembly and Web Workers relative to its
// own files (`new URL(..., import.meta.url)`), so it is served as static files
// under /spp/ and loaded without bundling. Only the circuits the app's pools
// use are copied (policy B without a global view key, and key ownership for
// registration); the package ships 272 MB of circuits for every policy.
// Every circuit file is checked against the package's own circuits.json.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The package is import-only (js/index.js); its root is one level up.
const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.resolve("stellar-private-payments"))), "..");
const pkg = JSON.parse(await readFile(path.join(pkgDir, "package.json"), "utf8"));
const out = path.resolve("public/spp");
export const CIRCUITS = ["policy_tx_2_2_B", "keyOwnership"];
const KINDS = ["r1cs", "graph.bin", "proving_key.bin"];

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "dist/circuits"), { recursive: true });
await cp(path.join(pkgDir, "js"), path.join(out, "js"), { recursive: true, filter: (f) => !f.includes(`${path.sep}types`) && !f.endsWith("varial.js") });
for (const f of await readdir(path.join(pkgDir, "dist"))) {
  if (/\.(js|wasm)$/.test(f)) await cp(path.join(pkgDir, "dist", f), path.join(out, "dist", f));
}
await cp(path.join(pkgDir, "dist/workers"), path.join(out, "dist/workers"), { recursive: true, filter: (f) => !f.endsWith(".d.ts") });

const lockText = await readFile(path.join(pkgDir, "dist/circuits/circuits.json"), "utf8");
const lock = JSON.parse(lockText);
for (const stem of CIRCUITS) {
  for (const kind of KINDS) {
    const name = kind === "proving_key.bin" ? `${stem}_proving_key.bin` : `${stem}.${kind}`;
    const bytes = await readFile(path.join(pkgDir, "dist/circuits", name));
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== lock[stem]?.[kind]) throw new Error(`spp-assets: ${name} is ${digest}, circuits.json says ${lock[stem]?.[kind]}`);
    await writeFile(path.join(out, "dist/circuits", name), bytes);
  }
}
await writeFile(path.join(out, "dist/circuits/circuits.json"), lockText);
console.log(`spp-assets: stellar-private-payments@${pkg.version} → public/spp (${CIRCUITS.join(", ")})`);
