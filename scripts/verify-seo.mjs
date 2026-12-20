import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL('../src/app/' + name, import.meta.url), "utf8");
const sitemap = read("sitemap.ts");
const robots = read("robots.ts");
const site = read("site-metadata.ts");
const root = read("layout.tsx");
assert.match(site, /https:\/\/stealthbridge\.vercel\.app/);
assert.match(site, /PUBLIC_ROUTES = \["\/", "\/send", "\/business", "\/developers", "\/privacy", "\/status", "\/docs"\]/);
for (const page of ["send", "business", "developers", "privacy", "status", "docs"]) {
  const source = read(page + "/page.tsx");
  assert.match(source, new RegExp(`canonical: "/${page}"`), page + " canonical");
  assert.match(source, /description,/, page + " description");
  assert.ok(read(page + "/opengraph-image.tsx").includes("ogCard"), page + " Open Graph image");
}
assert.match(sitemap, /PUBLIC_ROUTES\.map/);
for (const excluded of ["/app/", "/api/"]) assert.ok(robots.includes(excluded));
assert.match(root, /metadataBase:/);
assert.match(root, /summary_large_image/);
assert.ok(read("opengraph-image.tsx").includes("ogCard"));
console.log("SEO source assertions passed");
