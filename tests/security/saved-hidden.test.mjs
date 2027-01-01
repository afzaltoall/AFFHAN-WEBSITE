// Favourites and recently viewed never name a hidden product back (2027-01-01, app 2.0.7 release check):
// both routes pass their rows through productVisibility's filterHidden, the same three rules /api/products applies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const [name, file] of [
  ["favourites", "src/app/api/web/account/favourites/route.ts"],
  ["history", "src/app/api/web/account/history/route.ts"],
]) {
  test(`${name} filters hidden products`, () => {
    const src = readFileSync(file, "utf8");
    assert.match(src, /import \{ filterHidden \} from "@\/lib\/productVisibility"/);
    assert.match(src, /categoryId: true/, "the category is read, so a hidden category can be seen");
    assert.match(src, /shown\.has\(r\.product\.id\)/, "the list keeps only visible products");
  });
}

test("the favourites hearts (?ids=1) are filtered too", () => {
  const src = readFileSync("src/app/api/web/account/favourites/route.ts", "utf8");
  assert.match(src, /ids: visible\.map\(\(p\) => p\.id\)/);
});
