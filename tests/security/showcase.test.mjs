// A showcase (banners, home rows, the hero, Top Ranking, the homepage draws) never shows smoking, lighters, weapons or
// revealing finds, and from Home Office Storage only its checked storage (the owner, 2027-01-02, over "The Storage
// Room" showing a lighter, a slingshot, tattoo kit and a revealing dress). Search and a category's own page keep all.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");
const storageIds = () => {
  const src = read("src/lib/storage-first.ts");
  return src.slice(src.indexOf("STORAGE_FIRST_IDS")).match(/\d+/g).map(Number);
};

test("the list is ids only, and none of them is listed as checked storage", () => {
  const j = JSON.parse(read("src/lib/showcase-hidden-ids.json"));
  const app = JSON.parse(read("src/lib/app-hidden-ids.json"));
  assert.ok(j.ids.length > 2000);
  for (const id of j.ids) assert.ok(Number.isInteger(id) && id > 0);
  const banned = new Set([...j.ids, ...app.smoking, ...app.weapons]);
  const storage = storageIds();
  assert.equal(new Set(storage).size, storage.length, "no storage id twice");
  assert.deepEqual(storage.filter((id) => banned.has(id)), [], "no smoking or weapons id in the storage list");
});

test("a showcase is told apart by the address, never a header, and leaves out both lists", () => {
  const src = read("src/lib/showcase.ts");
  assert.match(src, /params\.get\("view"\) === "showcase"/);
  assert.doesNotMatch(src, /headers\.get/);
  assert.match(src, /\.\.\.hidden\.ids, \.\.\.APP_HIDDEN_IDS/);
  assert.match(src, /IS DISTINCT FROM \$\{STORAGE_FIRST_CATEGORY\} OR/, "Home Office Storage: only its checked storage");
});

test("/api/products: view=showcase in every query; Home Office Storage by its own name is browsed", () => {
  const src = read("src/app/api/products/route.ts");
  assert.match(src, /if \(showcase\) \{\s*moderationExclusion\.push\(showcaseSql\(\)\);/);
  assert.match(src, /=== "home office storage"/);
  assert.match(src, /const categoryId = namesStorage \? STORAGE_FIRST_CATEGORY : askedCategoryId;/);
  assert.match(src, /const query = namesStorage \? null : askedQuery;/, "so the storage comes first, the rest after");
});

test("the hero, the homepage draws and Top Ranking are showcases everywhere", () => {
  const products = read("src/lib/products.ts");
  assert.match(products, /AND \$\{showcaseSql\('"Product"'\)\}/, "the hero's pool");
  assert.match(products, /pool\.filter\(\(r\) => !exclude\.has\(r\.id\) && showcaseAllows\(r\)\)/, "and the stored pool");
  assert.equal((read("src/lib/homeGrid.ts").match(/AND \$\{showcaseSql\(\)\}/g) ?? []).length, 2, "both homepage reads");
  assert.match(read("src/lib/rankings.ts"), /AND \$\{showcaseSql\('"Product"'\)\}/);
});
