// The app hides the smoking and weapons ids (2027-01-02, Plan A for app 2.0.7); the website still shows them.
// The app marks every call with ?client=app (AFFHAN-FLUTTER lib/core/api.dart), and every route it reads products
// from leaves src/lib/app-hidden-ids.json out for that call only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");

test("the list holds the 1011 smoking and 359 weapons ids, numbers only", () => {
  const j = JSON.parse(read("src/lib/app-hidden-ids.json"));
  assert.equal(j.smoking.length, 1011);
  assert.equal(j.weapons.length, 359);
  for (const id of [...j.smoking, ...j.weapons]) assert.ok(Number.isInteger(id) && id > 0);
  assert.equal(new Set([...j.smoking, ...j.weapons]).size, 1370, "no id in both lists");
});

test("the app is told apart by the address, never a header", () => {
  const src = read("src/lib/app-hidden.ts");
  assert.match(src, /params\.get\("client"\) === "app"/);
  assert.doesNotMatch(src, /headers\.get/);
});

test("/api/products leaves them out of every query for the app only", () => {
  const src = read("src/app/api/products/route.ts");
  assert.match(src, /const forApp = isAppClient\(searchParams\);\s*if \(forApp\) \{\s*moderationExclusion\.push\(Prisma\.sql`p\."id" NOT IN \(\$\{Prisma\.join\(appHiddenIdList\(\)\)\}\)`\);/);
  assert.match(src, /getHeroFeed\(limit, forApp \? \[\.\.\.excludeIds, \.\.\.appHiddenIdList\(\)\] : excludeIds\)/, "the hero's pool too");
  assert.match(src, /data: forClient\(products, forApp\)/, "and a last filter on the answer");
});

test("a direct link is a 404 for the app", () => {
  const src = read("src/app/api/products/[id]/route.ts");
  assert.match(src, /if \(isAppClient\(request\) && isAppHidden\(productId\)\) \{\s*return new NextResponse\("Not Found", \{ status: 404 \}\);/);
});

test("suggestions, camera search and rankings filter for the app", () => {
  assert.match(read("src/app/api/search/suggestions/route.ts"), /const products = forClient\(found, forApp\)\.slice\(0, 7\);/);
  const image = read("src/app/api/search/image/route.ts");
  assert.match(image, /if \(isAppClient\(origin\)\) params\.set\("client", "app"\);/, "its search asks /api/products as the app");
  assert.match(image, /!\(isAppClient\(request\) && isAppHidden\(found\.id\)\)/, "its exact match too");
  assert.match(read("src/app/api/rankings/route.ts"), /products: forClient\(g\.products, true\)/);
});

test("saved and recently viewed filter for the app, hearts too", () => {
  const fav = read("src/app/api/web/account/favourites/route.ts");
  assert.match(fav, /const visible = forClient\(await filterHidden\(/);
  assert.match(fav, /const shown = new Set\(forClient\(await filterHidden\(/);
  assert.match(read("src/app/api/web/account/history/route.ts"), /forClient\(await filterHidden\([\s\S]*isAppClient\(request\)\)/);
});

test("product notifications (app only) never pick one", () => {
  assert.match(read("src/lib/server/product-news.ts"), /const blockedProducts = \[\.\.\.\(blockedProductIdList\(\) \?\? \[\]\), \.\.\.appHiddenIdList\(\)\];/);
});
