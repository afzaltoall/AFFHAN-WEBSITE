// Home, Garden & Furniture > Smoking Accessories (the owner, 2027-01-02): on the website only. The app never lists it
// (category tree, search chips), no showcase shows its products, and search keeps them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");

test("one fixed id", () => {
  assert.match(read("src/lib/smoking-category.ts"), /export const SMOKING_CATEGORY = "AFFHAN-L2-SMOKING-ACCESSORIES";/);
});

test("the app's category list leaves it out; the website's keeps it", () => {
  const src = read("src/app/api/categories/route.ts");
  assert.match(src, /const forApp = request \? isAppClient\(request\) : false;/);
  assert.match(src, /data: forApp \? cached\.data\.filter\(\(c\) => c\.id !== SMOKING_CATEGORY && c\.parentId !== SMOKING_CATEGORY\) : cached\.data/);
});

test("the app's search offers no chip for it, and its products still come", () => {
  const src = read("src/app/api/products/route.ts");
  assert.match(src, /\.filter\(\(f\) => !\(forApp && f\.id === SMOKING_CATEGORY\)\)/);
  assert.match(src, /primary: resolved\.categories\.primary\.filter\(\(h\) => !\(forApp && h\.id === SMOKING_CATEGORY\)\)/);
  assert.doesNotMatch(src, /moderationExclusion\.push\([^)]*SMOKING_CATEGORY/, "never taken out of the products");
});

test("no showcase and no Top Ranking card shows it", () => {
  const sc = read("src/lib/showcase.ts");
  assert.match(sc, /row\.categoryId === SMOKING_CATEGORY\) return false/);
  assert.match(sc, /IS DISTINCT FROM \$\{SMOKING_CATEGORY\}/);
  assert.match(read("src/lib/rankings.ts"), /lc\.categoryId !== SMOKING_CATEGORY/);
});
