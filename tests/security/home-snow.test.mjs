// The homepage's Christmas snow (2026-12-23, the owner over claude.ai's snowfall: "homepage la panu first"): it
// never stands in the way of the page (fetched after load and idle, no press taken, never under reduce motion or
// Save-Data), it is the homepage's alone, it ends with the season, and its off switch is in the Privacy Policy.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\r\n/g, "\n");

test("the switch, and the season's end the owner was told (after 6 January)", () => {
  const xmas = read("src/lib/christmas.ts");
  assert.match(xmas, /export const CHRISTMAS_SNOW = (true|false);/);
  assert.match(xmas, /export const SNOW_UNTIL = Date\.parse\("2027-01-07T00:00:00\+05:30"\);/);
  const home = read("src/components/snow/HomeSnow.tsx");
  assert.match(home, /if \(!CHRISTMAS_SNOW \|\| Date\.now\(\) >= SNOW_UNTIL \|\| unwelcome\(\)\) return;/);
});

test("nothing of the engine is on the first load: fetched once the page has loaded and gone quiet", () => {
  const home = read("src/components/snow/HomeSnow.tsx");
  assert.match(home, /import\("\.\/snow-engine"\)/);
  assert.match(home, /import type \{ SnowHandle \} from "\.\/snow-engine";/);
  assert.doesNotMatch(home, /^import \{[^}]*\} from "\.\/snow-engine";/m, "a plain import would put the engine in the page's own bundle");
  assert.match(home, /document\.readyState === "complete"/);
  assert.match(home, /addEventListener\("load", loaded, \{ once: true \}\)/);
  assert.match(home, /requestIdleCallback\(run, \{ timeout: 2500 \}\)/);
});

test("never under reduce motion or Save-Data", () => {
  const home = read("src/components/snow/HomeSnow.tsx");
  assert.match(home, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return true;/);
  assert.match(home, /connection\?\.saveData === true/);
});

test("only the homepage snows", () => {
  const users = fs
    .readdirSync(new URL("../../src", import.meta.url), { recursive: true })
    .map((f) => `src/${String(f).replace(/\\/g, "/")}`)
    .filter((f) => /\.(tsx|ts)$/.test(f) && /<HomeSnow\b/.test(read(f)));
  assert.deepEqual(users, ["src/app/page.tsx"]);
});

test("the snow takes no press: its canvases and the ledge over the search let every click through", () => {
  const engine = read("src/components/snow/snow-engine.ts");
  assert.match(engine, /s\.pointerEvents = "none";/);
  assert.match(engine, /c\.setAttribute\("aria-hidden", "true"\);/);
  assert.match(engine, /addEventListener\("touchstart", onTouch, \{ passive: true \}\)/);
  assert.match(engine, /addEventListener\("touchmove", onTouch, \{ passive: true \}\)/);
  const hero = read("src/components/sections/HeroSearchSection.tsx");
  assert.match(hero, /<span data-snow-ledge="" data-snow-max="19" aria-hidden="true" className="pointer-events-none absolute inset-0" \/>/);
});

test("the snow settles on every box of the hero, never only the search (the owner, 2026-12-25)", () => {
  const hero = read("src/components/sections/HeroSearchSection.tsx");
  assert.equal((hero.match(/snow=\{CHRISTMAS_SNOW \? 26 : undefined\}/g) ?? []).length, 2, "Full Catalog and Top Ranking");
  const pill = read("src/components/ui/QuickLinkPill.tsx");
  assert.match(pill, /\{snow \? <span data-snow-ledge="" data-snow-max=\{snow\} aria-hidden="true" className="pointer-events-none absolute inset-0" \/> : null\}/);
  const grid = read("src/components/sections/MarketplaceHeroSection.tsx");
  assert.match(grid, /<span data-snow-ledge="" data-snow-max="22" data-snow-radius="28" aria-hidden="true" className="pointer-events-none absolute inset-0 z-30" \/>/, "the categories panel");
  assert.match(grid, /<span data-snow-ledge="" data-snow-max="17" data-snow-radius="28" aria-hidden="true" className="pointer-events-none absolute inset-0" \/>/, "every card");
  assert.match(grid, /className=\{`col-span-1 relative flex items-start /, "the card's cell holds its box");
  const engine = read("src/components/snow/snow-engine.ts");
  assert.match(engine, /if \(!pending\.has\(el\) && !piles\.some\(\(p\) => p\.ledge === el\)\) pending\.add\(el\);/, "cards that come later get theirs");
  assert.match(engine, /else if \(made < 3 && near\(el\)\) \{/, "three a frame at most, as the page reaches them");
  assert.match(engine, /if \(p\.ledge && !p\.ledge\.isConnected\) \{/, "and those taken away lose theirs");
});

test("its button: a real button with a state, and the choice kept under one key the Privacy Policy names", async () => {
  const home = read("src/components/snow/HomeSnow.tsx");
  assert.match(home, /<button\s+type="button"\s+onClick=\{toggle\}\s+aria-pressed=\{on\}\s+aria-label="Snow"/);
  assert.match(home, /const OFF_KEY = "affhan:snow";/);
  assert.equal((home.match(/localStorage\.\w+\(/g) ?? []).length, 3, "read, set and removed in one place each");
  const { PRIVACY_POLICY } = await import("../../src/lib/site-legal.ts");
  const text = JSON.stringify(PRIVACY_POLICY);
  assert.match(text, /whether you turned off the snow on the homepage/);
});

test("leaving the homepage takes it at once; the button and the season's end let it melt", () => {
  const home = read("src/components/snow/HomeSnow.tsx");
  assert.match(home, /if \(gently\.current\) handle\?\.stop\(\);\s*else handle\?\.destroy\(\);/);
  const engine = read("src/components/snow/snow-engine.ts");
  assert.match(engine, /stop\(\) \{\s*ending = true;\s*\}/);
  assert.match(engine, /flakesCanvas\.remove\(\);\s*for \(const p of piles\) p\.canvas\.remove\(\);/);
});
