// Product suggestions in the app's notifications: which categories, how often, in what words (2026-12-04, the owner:
// "products ... in notifications", "related categories and products"; src/lib/product-news-rules.ts).
// Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HALF_LIFE_DAYS,
  MATCHED_GAP_HOURS,
  NEWS_BODY_MAX,
  NEWS_TITLE_MAX,
  POPULAR_GAP_HOURS,
  WEIGHT,
  categoryOrder,
  isDue,
  productNewsText,
  rankCategories,
} from "@/lib/product-news-rules";

const sig = (categoryId, weight, ageDays = 0) => ({ categoryId, weight, ageDays });

test("a request weighs most, then a save, then a look", () => {
  assert.ok(WEIGHT.asked > WEIGHT.saved && WEIGHT.saved > WEIGHT.viewed);
  // Two looks at shoes, one request for lights: lights first.
  assert.deepEqual(rankCategories([sig("shoes", WEIGHT.viewed), sig("shoes", WEIGHT.viewed), sig("lights", WEIGHT.asked)]), ["lights", "shoes"]);
});

test("old looks count less: a look a month ago is outweighed by one today", () => {
  assert.deepEqual(rankCategories([sig("old", WEIGHT.viewed, 2 * HALF_LIFE_DAYS), sig("old", WEIGHT.viewed, 2 * HALF_LIFE_DAYS), sig("new", WEIGHT.viewed, 0)]), ["new", "old"]);
});

test("the top three, products with no category left out, ties in a fixed order", () => {
  const ranked = rankCategories([sig("a", 1), sig("b", 1), sig("c", 1), sig("d", 1), sig(null, 9)]);
  assert.deepEqual(ranked, ["a", "b", "c"]);
  assert.deepEqual(rankCategories([]), [], "nothing to go on: the popular ones instead");
});

test("matched every two days, popular every three, never two the same run", () => {
  const now = new Date("2026-12-10T13:30:00Z");
  const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000);
  assert.equal(isDue(null, true, now), true, "never sent one");
  assert.equal(isDue(hoursAgo(24), true, now), false, "a day ago: not yet");
  assert.equal(isDue(hoursAgo(48), true, now), true, "two days ago: matched, due");
  assert.equal(isDue(hoursAgo(48), false, now), false, "two days ago: popular waits a third");
  assert.equal(isDue(hoursAgo(72), false, now), true);
  // The daily run drifts by minutes: a margin under whole days, so it is due on the right day.
  assert.ok(MATCHED_GAP_HOURS < 48 && MATCHED_GAP_HOURS >= 44);
  assert.ok(POPULAR_GAP_HOURS < 72 && POPULAR_GAP_HOURS >= 68);
});

test("categories take turns: the last suggestion's goes to the back", () => {
  assert.deepEqual(categoryOrder(["a", "b", "c"], "a"), ["b", "c", "a"]);
  assert.deepEqual(categoryOrder(["a", "b", "c"], "z"), ["a", "b", "c"], "the last one's category is no longer among them");
  assert.deepEqual(categoryOrder(["a"], "a"), ["a"], "only one: it again, with a product not sent before");
  assert.deepEqual(categoryOrder(["a", "b"], null), ["a", "b"]);
});

test("the words: the category it was picked from, then the product; never a price", () => {
  assert.deepEqual(productNewsText({ productName: "Breathable leather loafers", categoryName: "Casual Shoes", matched: true }), {
    title: "Picked for you in Casual Shoes",
    body: "Breathable leather loafers",
  });
  assert.equal(productNewsText({ productName: "LED panel light", categoryName: "Lighting", matched: false }).title, "Popular on AFFHAN");
  assert.equal(productNewsText({ productName: "LED panel light", categoryName: null, matched: true }).title, "Popular on AFFHAN", "no category name: no claim of a match");
  const long = productNewsText({ productName: "word ".repeat(80), categoryName: "A very long category name ".repeat(4), matched: true });
  assert.ok(long.title.length <= NEWS_TITLE_MAX && long.body.length <= NEWS_BODY_MAX);
  assert.ok(long.title.endsWith("…") && long.body.endsWith("…"));
  assert.equal(productNewsText({ productName: "   ", categoryName: "Lighting", matched: true }).body, "A product you may like");
});
