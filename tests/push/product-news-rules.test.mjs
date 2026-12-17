// Product suggestions in the app's notifications: which products, how often, in what words (2026-12-04, the owner:
// "products ... in notifications"; 2026-12-17: "similar ... trending ... user partha products pakadha products ...
// per day 3 or 4"; src/lib/product-news-rules.ts).
// Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HALF_LIFE_DAYS,
  MIN_GAP_MINUTES,
  NEWS_BODY_MAX,
  NEWS_TITLE_MAX,
  PER_DAY,
  SLOTS_IST,
  WEIGHT,
  categoryOrder,
  isDue,
  istDay,
  kindOrder,
  minShared,
  nameKey,
  nameKeywords,
  productNewsText,
  rankCategories,
  readableName,
  seedProducts,
} from "@/lib/product-news-rules";

const sig = (categoryId, weight, ageDays = 0, extra = {}) => ({ categoryId, weight, ageDays, ...extra });

test("a request weighs most, then a save, then a look", () => {
  assert.ok(WEIGHT.asked > WEIGHT.saved && WEIGHT.saved > WEIGHT.viewed);
  assert.deepEqual(rankCategories([sig("shoes", WEIGHT.viewed), sig("shoes", WEIGHT.viewed), sig("lights", WEIGHT.asked)]), ["lights", "shoes"]);
});

test("old looks count less: a look a month ago is outweighed by one today", () => {
  assert.deepEqual(rankCategories([sig("old", WEIGHT.viewed, 2 * HALF_LIFE_DAYS), sig("old", WEIGHT.viewed, 2 * HALF_LIFE_DAYS), sig("new", WEIGHT.viewed, 0)]), ["new", "old"]);
});

test("the top three, products with no category left out, ties in a fixed order", () => {
  assert.deepEqual(rankCategories([sig("a", 1), sig("b", 1), sig("c", 1), sig("d", 1), sig(null, 9)]), ["a", "b", "c"]);
  assert.deepEqual(rankCategories([]), []);
});

test("four a day, at four times in India, never two within the gap", () => {
  assert.equal(PER_DAY, 4);
  assert.deepEqual([...SLOTS_IST], ["10:00", "13:00", "17:00", "20:00"]);
  const at = (iso) => new Date(iso);
  const now = at("2026-12-17T14:30:00Z"); // 20:00 in India
  assert.equal(isDue([], now), true, "never sent one");
  assert.equal(isDue([at("2026-12-17T13:00:00Z")], now), false, "90 minutes ago: not yet");
  assert.equal(isDue([at("2026-12-17T11:30:00Z")], now), true, "17:00's, three hours ago");
  const three = [at("2026-12-17T04:30:00Z"), at("2026-12-17T07:30:00Z"), at("2026-12-17T11:30:00Z")];
  assert.equal(isDue(three, now), true, "the day's fourth");
  assert.equal(isDue([...three, at("2026-12-17T01:00:00Z")], now), false, "four today already (06:30 India counts as today)");
  // Yesterday evening in India is not today, though it is the same UTC date.
  assert.equal(istDay(at("2026-12-16T18:29:00Z")), "2026-12-16");
  assert.equal(istDay(at("2026-12-16T18:31:00Z")), "2026-12-17");
  // The four slots are three hours or more apart, so the gap never holds back a slot's run.
  assert.ok(MIN_GAP_MINUTES < 180 && MIN_GAP_MINUTES >= 120);
});

test("the kinds take turns, and the next one is tried when one has nothing", () => {
  const firsts = (from) => [0, 1, 2, 3].map((i) => kindOrder(from + i, true)[0]);
  assert.deepEqual(firsts(0), ["similar", "trending", "liked", "discover"], "day one");
  assert.deepEqual(firsts(4), ["trending", "liked", "discover", "similar"], "day two: each time of day another kind");
  for (let day = 0; day < 8; day++) assert.equal(new Set(firsts(day * 4)).size, 4, "never the same kind twice in a day");
  for (let n = 0; n < 10; n++) assert.equal(new Set(kindOrder(n, true)).size, 4, "every kind, once");
  assert.deepEqual(kindOrder(0, false), ["trending", "discover"], "nothing to go on: trending and new categories only");
  assert.deepEqual(kindOrder(1, false), ["discover", "trending"]);
});

test("categories take turns: the last two suggestions' go to the back", () => {
  assert.deepEqual(categoryOrder(["a", "b", "c"], ["a", "b"]), ["c", "a", "b"]);
  assert.deepEqual(categoryOrder(["a", "b", "c"], ["z", null]), ["a", "b", "c"]);
  assert.deepEqual(categoryOrder(["a"], ["a"]), ["a"]);
  assert.deepEqual(categoryOrder(["a", "b"], []), ["a", "b"]);
});

test("similar: the words that say what a product is, without the filler", () => {
  assert.deepEqual(nameKeywords("2024 New Fashion Women's Wireless Bluetooth Earphones Sports Earbuds"), ["women", "wireless", "bluetooth", "earphones", "sports", "earbuds"]);
  assert.deepEqual(nameKeywords("Hot Sale 100W USB-C Fast Charger"), ["100w", "usb", "fast", "charger"]);
  assert.equal(nameKeywords("a b 12 the new").length, 0);
  assert.equal(nameKeywords("one two three four five six seven eight nine ten eleven").length, 8);
  assert.equal(minShared(["a", "b", "c"]), 2);
  assert.equal(minShared(["charger"]), 1);
  // The same product under another id is the same name.
  assert.equal(nameKey("Fast  Charger, 100W!"), nameKey("fast charger 100w"));
});

test("similar: the products to start from, strongest and newest first, each once", () => {
  const seeds = seedProducts([
    sig("c1", WEIGHT.viewed, 30, { productId: 1, name: "Old look", how: "viewed" }),
    sig("c2", WEIGHT.asked, 1, { productId: 2, name: "Asked yesterday", how: "asked" }),
    sig("c3", WEIGHT.viewed, 0, { productId: 3, name: "Looked today", how: "viewed" }),
    sig("c3", WEIGHT.viewed, 0, { productId: 3, name: "Looked today", how: "viewed" }),
    sig("c4", WEIGHT.saved, 0, { productId: 4, name: "", how: "saved" }),
  ]);
  assert.deepEqual(seeds.map((s) => s.productId), [2, 3, 1], "no name, no seed");
});

test("the words: why it was picked, then the product; never a price", () => {
  const t = (kind, extra = {}) => productNewsText({ productName: "Breathable leather loafers", categoryName: "Casual Shoes", kind, ...extra });
  assert.deepEqual(t("liked"), { title: "Picked for you in Casual Shoes", body: "Breathable leather loafers" });
  assert.equal(t("similar", { how: "viewed" }).title, "Similar to what you viewed");
  assert.equal(t("similar", { how: "asked" }).title, "Similar to what you asked about");
  assert.equal(t("similar", { how: "saved" }).title, "Similar to what you saved");
  assert.equal(t("trending").title, "Trending on AFFHAN");
  assert.equal(t("discover").title, "Discover Casual Shoes");
  assert.equal(productNewsText({ productName: "x", categoryName: null, kind: "discover" }).title, "Something new on AFFHAN");
  const long = productNewsText({ productName: "word ".repeat(80), categoryName: "A very long category name ".repeat(4), kind: "liked" });
  assert.ok(long.title.length <= NEWS_TITLE_MAX && long.body.length <= NEWS_BODY_MAX);
  assert.ok(long.title.endsWith("…") && long.body.endsWith("…"));
  assert.equal(productNewsText({ productName: "   ", categoryName: "Lighting", kind: "liked" }).body, "A product you may like");
  for (const kind of ["similar", "liked", "trending", "discover"]) assert.doesNotMatch(JSON.stringify(t(kind)), /\$|₹|price/i);
});

test("only names that read well in a notification: English, not too short, not a list of keywords", () => {
  assert.equal(readableName("Breathable air conditioning summer cool thin blanket"), true);
  assert.equal(readableName("Monitorständer Monitor Stand Dual Bildschirmerhöhung"), false, "German");
  assert.equal(readableName("蓝牙耳机 Bluetooth earphones"), false, "Chinese");
  assert.equal(readableName("Mop"), false, "too short to say what it is");
  assert.equal(readableName("word ".repeat(40)), false, "a list of keywords");
  assert.equal(readableName("100W USB-C Fast Charger, 3-Port (2024)"), true, "digits and punctuation are fine");
});
