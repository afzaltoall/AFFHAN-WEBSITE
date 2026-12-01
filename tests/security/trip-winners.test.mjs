// The Free China Trip's winners on the trip's own page (2026-12-01, the morning of the draw, the owner: "the 5 winners
// are selected now list their names in page now free china trip page congratulation to the winners animative
// perfection"). Every trip page shows them once the live draw has a winner: read from the draw itself, the live draw's
// alone, with only what the TV showed of each person drawn (Privacy Policy section 12 says the page lists them), never a
// mobile number, a count or who drew; never indexed; read again when a live seat changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TRIP_PRIVACY } from "../../src/lib/trip-legal.ts";

/** A source file's code, its comments taken out. */
const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const raw = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the winners are read from the live draw itself, with only their Trip ID, name, city and country", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const fn = server.slice(server.indexOf("export async function tripWinners("), server.indexOf("export async function drawPool("));
  assert.ok(fn.length > 100, "tripWinners is there");
  const sql = /\$queryRaw`([\s\S]*?)`/.exec(fn)[1];
  assert.match(sql, /WHERE d\."mode" = 'live'/, "never a rehearsal's");
  assert.match(sql, /SELECT d\."id", d\."number", d\."drawnAt", d\."releasedAt", a\."status", a\."referenceNo", a\."fullName", a\."city", a\."country"\s/);
  assert.doesNotMatch(sql, /phone|customerKey|drawnBy|poolHash|poolSize|releaseNote|email|passport|document/i);
  assert.match(fn, /if \(isMissingTable\(e\)\) return null;\s*throw e;/, "a database error is never read as no winners");
  // What the page is handed: the seat, the Trip ID, the name, the city, the country.
  const shared = read("src/lib/lucky-draw-shared.ts");
  const winner = /export interface TripWinner \{([\s\S]*?)\}/.exec(shared)[1];
  assert.deepEqual(
    [...winner.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]),
    ["seat", "tripId", "name", "city", "country"],
  );
});

test("the page: the countdown until the live draw has a winner, the winners from then on, never indexed", () => {
  const page = read("src/app/free-china-trip/closed/page.tsx");
  assert.match(page, /export const revalidate = 60;/);
  assert.match(page, /const winners = cache\(tripWinners\);/, "read once for the title and the page");
  assert.match(page, /\{won \? <TripWinnersExperience winners=\{won\} \/> : <TripClosedExperience \/>\}/);
  assert.match(page, /const robots = \{ index: false, follow: true \};/);
  // Read again at once when a live seat is released or restored, or the live draw cleared.
  const release = read("src/app/api/admin/lucky-draw/release/route.ts");
  assert.match(release, /if \(changed && mode === "live"\) revalidatePath\("\/free-china-trip\/closed", "page"\);/);
  const clear = read("src/app/api/admin/lucky-draw/clear/route.ts");
  assert.match(clear, /if \(mode === "live"\) revalidatePath\("\/free-china-trip\/closed", "page"\);/);
  // The door still sends every trip page there.
  assert.match(read("src/proxy.ts"), /const CLOSED = `\$\{TRIP\}\/closed\/`;/);
});

test("the winners' page shows each winner's seat, name, city, country and Trip ID, and never a count", () => {
  const ui = read("src/components/TripAccess/TripWinnersExperience.tsx");
  assert.match(ui, /<p className=\{`\$\{DISPLAY\} twn-name`\}>\{w\.name\}<\/p>/);
  assert.match(ui, /\[w\.city, w\.country\]\.filter\(Boolean\)\.join\(", "\)/);
  assert.match(ui, /<span className="twn-id">\{w\.tripId\}<\/span>/);
  assert.match(ui, /<p className="twn-open">\{TRIP_WINNERS\.open\}<\/p>/, "a seat open says so");
  assert.doesNotMatch(ui, /phone|poolSize|applicants|\d{3,}/i, "no mobile number and no count");
  const words = read("src/components/TripAccess/content.ts");
  assert.match(words, /title: "Congratulations",\s*to: "to our winners",/);
  assert.match(words, /open: "To be drawn again",/);
  assert.doesNotMatch(words.slice(words.indexOf("export const TRIP_WINNERS")), /\d{3,}/, "no count in its words");
});

test("the celebration: nothing under reduced motion, drawn only while seen, settling on a phone", () => {
  const sky = read("src/components/TripAccess/Celebration.tsx");
  assert.match(sky, /if \(window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return;/);
  assert.match(sky, /const onVisibility = \(\) => \(document\.hidden \? stop\(\) : run\(\)\);/);
  assert.match(sky, /raf = alive\(\) \? requestAnimationFrame\(frame\) : 0;/);
  assert.match(sky, /next < opening\.length \|\| !lite \|\|/, "on a phone the page rests once the opening has settled");
  // Fireworks only out at a computer's sides: under 900px every side is behind words (the film's stars went from phones).
  assert.match(sky, /const fire = \(left: boolean\) => \{\s*if \(W < 900\) return;/);
  const phone = sky.slice(sky.indexOf("const opening"), sky.indexOf(": [", sky.indexOf("const opening") + 60));
  assert.doesNotMatch(phone, /fire\(/, "a phone's opening is confetti alone");
  const css = raw("src/components/TripAccess/trip-winners.css");
  assert.match(css, /\.twn-sky \{\s*position: fixed;\s*inset: 0;\s*width: 100%;\s*height: 100%;\s*pointer-events: none;/, "never in the way of a press");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.twn-in,\s*\.twn-ticket,/);
  assert.match(css, /@media \(max-width: 767\.98px\) \{\s*\.twn-beam \{ display: none; \}/, "no stage lights on a phone");
});

test("the trip's Privacy Policy says the winners are listed on the trip's page, with the same details as the screen", () => {
  const text = JSON.stringify(TRIP_PRIVACY.sections.find((x) => x.n === 12));
  assert.match(text, /If you are selected as a winner, Affhan may publish or communicate limited winner information as part of the official winner announcement\./);
  assert.match(text, /The winners are also listed on the Free China Business Trip page of Affhan's website, with their name, city, country and Trip ID\./);
  assert.equal(TRIP_PRIVACY.updated, "1 December 2026");
});

test("the console says the page lists the winners, and that clearing the live draw takes them off it", () => {
  const preview = read("src/components/admin/TripCountdownPreview.tsx");
  assert.match(preview, /\{winners \? "Winners" : "Countdown"\}/);
  assert.match(read("src/app/admin/(console)/trip-countdown/page.tsx"), /const winners = !!\(await tripWinners\(\)\);/);
  assert.match(read("src/components/admin/LuckyDrawBoard.tsx"), /"The winners come off the Free China Trip page on the website too\.",/);
});
