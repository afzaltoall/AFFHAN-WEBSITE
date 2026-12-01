// The Free China Trip's lucky draw (2026-11-10): the TV screen's pass, who can do what, what the screen may show, and
// how a draw is made. The owner: "our CEO will click draw ... we will put the page on the TV ... it must not get stuck".
// The pass (src/lib/draw-screen-token.ts) lets the TV keep drawing whatever the console's thirty-minute session does;
// it must never pass for an admin session, nor a session for it, and it can read the board without anyone's mobile
// number and press Draw, nothing else. Those cookies are re-made here by hand, as session-token.ts makes them.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { DRAW_SCREEN_MS, readDrawScreen, signDrawScreen } from "../../src/lib/draw-screen-token.ts";
import { signTripApplicantToken } from "../../src/lib/trip-applicant-token.ts";
import { TRIP_PRIVACY, TRIP_TERMS } from "../../src/lib/trip-legal.ts";

const SECRET = "s".repeat(48);
const NOW = 1_800_000_000_000;
const CLAIMS = { adminId: "admin-1", tokenVersion: 3, mode: "live" };

/** A source file's code, its comments taken out. */
const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const API = "src/app/api/admin/lucky-draw";

test("a screen pass reads back as the admin, account version and mode it was made for, until it ends", () => {
  const token = signDrawScreen(CLAIMS, SECRET, NOW);
  assert.deepEqual(readDrawScreen(token, SECRET, NOW), { ...CLAIMS, expiresAt: NOW + DRAW_SCREEN_MS });
  assert.ok(readDrawScreen(token, SECRET, NOW + DRAW_SCREEN_MS - 1));
  assert.equal(readDrawScreen(token, SECRET, NOW + DRAW_SCREEN_MS), null, "ended");
  assert.equal(DRAW_SCREEN_MS, 12 * 60 * 60 * 1000);
  const rehearsal = readDrawScreen(signDrawScreen({ ...CLAIMS, mode: "rehearsal" }, SECRET, NOW), SECRET, NOW);
  assert.equal(rehearsal?.mode, "rehearsal");
});

test("a pass altered, signed with another secret, or read without one, is no pass", () => {
  const token = signDrawScreen(CLAIMS, SECRET, NOW);
  const [payload, sig] = token.split(".");
  const data = JSON.parse(Buffer.from(payload, "base64url").toString());
  for (const change of [{ mode: "rehearsal" }, { sub: "admin-2" }, { v: 4 }, { exp: data.exp + 1 }]) {
    const forged = Buffer.from(JSON.stringify({ ...data, ...change })).toString("base64url");
    assert.equal(readDrawScreen(`${forged}.${sig}`, SECRET, NOW), null, JSON.stringify(change));
  }
  assert.equal(readDrawScreen(token, "t".repeat(48), NOW), null);
  assert.equal(readDrawScreen(token, null, NOW), null);
  for (const junk of ["", ".", "a.b", `${payload}.`, `${payload}.${sig}.x`, null, undefined]) assert.equal(readDrawScreen(junk, SECRET, NOW), null);
});

test("a pass claiming to last longer than any signed, or of another kind or mode, is refused even when signed right", () => {
  const key = crypto.createHmac("sha256", SECRET).update("affhan lucky draw screen v1").digest();
  const make = (d) => {
    const p = Buffer.from(JSON.stringify(d)).toString("base64url");
    return `${p}.${crypto.createHmac("sha256", key).update(p).digest("base64url")}`;
  };
  const good = { kind: "draw-screen", sub: "admin-1", v: 3, mode: "live", exp: NOW + 1000 };
  assert.ok(readDrawScreen(make(good), SECRET, NOW), "made the way signDrawScreen makes it");
  assert.equal(readDrawScreen(make({ ...good, exp: NOW + DRAW_SCREEN_MS + 1 }), SECRET, NOW), null, "too long");
  assert.equal(readDrawScreen(make({ ...good, kind: "trip-applicant" }), SECRET, NOW), null);
  assert.equal(readDrawScreen(make({ ...good, mode: "test" }), SECRET, NOW), null);
  assert.equal(readDrawScreen(make({ ...good, v: "3" }), SECRET, NOW), null);
  assert.equal(readDrawScreen(make({ ...good, sub: "" }), SECRET, NOW), null);
});

test("a pass is never an admin session, nor a session or another cookie a pass", () => {
  const token = signDrawScreen(CLAIMS, SECRET, NOW);
  const [payload, sig] = token.split(".");
  // readSession's check: HMAC-SHA256 of the payload with AUTH_SECRET itself.
  assert.notEqual(sig, crypto.createHmac("sha256", SECRET).update(payload).digest("base64url"));
  const session = Buffer.from(JSON.stringify({ id: "admin-1", email: "x@affhan.com", name: null, role: "admin", tokenVersion: 3, iat: NOW })).toString("base64url");
  const sessionToken = `${session}.${crypto.createHmac("sha256", SECRET).update(session).digest("base64url")}`;
  assert.equal(readDrawScreen(sessionToken, SECRET, NOW), null);
  assert.equal(readDrawScreen(signTripApplicantToken("app-1", SECRET, NOW), SECRET, NOW), null);
});

test("the pass is a cookie of its own per mode: httpOnly, same-site only, sent only to the lucky draw's routes", () => {
  const src = read("src/lib/server/draw-screen.ts");
  assert.match(src, /const COOKIE_PATH = "\/api\/admin\/lucky-draw";/);
  assert.match(src, /httpOnly: true,/);
  assert.match(src, /sameSite: "strict" as const,/);
  assert.match(src, /export const drawScreenCookie = \(mode: DrawScreenMode\) => `affhan_draw_\$\{mode\}`;/);
  // Checked against the admin's account as it is now: a password change or "sign out everywhere" ends it.
  assert.match(src, /if \(!row \|\| row\.tokenVersion !== claims\.tokenVersion\) return null;/);
  assert.match(src, /if \(!claims \|\| claims\.mode !== mode\) return null;/);
});

test("the TV holds its pass from the moment it opens, renewed while the console's session lasts", () => {
  // Once the console's session has ended no pass can be had: asked for only after a refusal, it would come too late.
  const screen = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(screen, /await openPass\(\);[\s\S]{0,240}?const board = await fetchBoard\(\);/);
  assert.match(screen, /const PASS_EVERY_MS = 30 \* 60_000;/);
  assert.match(screen, /if \(Date\.now\(\) - passAt\.current > PASS_EVERY_MS\) \{\s*passAt\.current = Date\.now\(\);\s*await openPass\(\);/);
});

test("only an admin's own session releases, restores, clears a mode's draws or opens a screen; the pass only reads and draws", () => {
  assert.ok(!fs.existsSync(new URL(`../../${API}/rehearsal/route.ts`, import.meta.url)), "the rehearsal-only clear became Clear (2026-11-27)");
  for (const route of ["release", "clear", "screen"]) {
    const src = read(`${API}/${route}/route.ts`);
    assert.match(src, /const admin = await consoleAdmin\(\);\s*if \(!admin\) return/, route);
    assert.doesNotMatch(src, /drawActor/, `${route} never takes the screen's pass`);
  }
  for (const route of ["board", "draw", "pool"]) {
    const src = read(`${API}/${route}/route.ts`);
    assert.match(src, /const actor = await drawActor\(mode\);\s*if \(!actor\) return NextResponse\.json\([^)]*\{ status: 401 \}\);/, route);
  }
});

test("the TV screen never holds a mobile number: the pass and the screen's own requests get the public board", () => {
  const board = read(`${API}/board/route.ts`);
  assert.match(board, /const forScreen = actor\.kind === "screen" \|\| req\.nextUrl\.searchParams\.get\("view"\) === "screen";/);
  assert.match(board, /forScreen \? await drawBoard\(mode, false\) : await drawBoard\(mode, true\)/);
  const draw = read(`${API}/draw/route.ts`);
  assert.match(draw, /const forScreen = actor\.kind === "screen" \|\| body\.view === "screen";/);
  // The public card is made field by field, and the phone is not one of them.
  const server = read("src/lib/server/lucky-draw.ts");
  const publicCards = /cards: cards\.map\(\s*\(\{([^}]*)\}\): DrawCardPublic/.exec(server);
  assert.ok(publicCards, "the public cards are picked field by field");
  assert.doesNotMatch(publicCards[1], /phone|drawnBy|poolHash|release|applicationId|status/);
  const shared = read("src/lib/lucky-draw-shared.ts");
  const publicType = /export interface DrawCardPublic \{([\s\S]*?)\}/.exec(shared);
  assert.doesNotMatch(publicType[1], /phone/);
  // The list everyone scrolls past in: Trip ID, name, city and country, and nothing else.
  const entries = /const entries = tripIds\.map\(\(tripId, k\): DrawPoolEntry => \[(.*)\]\);/.exec(server);
  assert.ok(entries, "the list is made a person at a time, from the pool's arrays");
  assert.deepEqual(entries[1].split(/, (?![^(]*\))/).map((x) => x.trim()), ["tripId", 'personName(names[k] ?? "")', 'personName(cities[k] ?? "")', 'countries[k] ?? ""']);
  // The arrays are the pool's Trip IDs, names, cities and countries, and nothing else.
  const arrays = /const poolArrays = \(mode: DrawMode, drawn = true\) => Prisma\.sql`\s*SELECT (.*)\s*FROM \(\$\{pool\(mode, drawn\)\}\) p`;/.exec(server);
  assert.ok(arrays, "the list's arrays are the pool's own query");
  assert.deepEqual([...arrays[1].matchAll(/array_agg\(p\."(\w+)"\)/g)].map((m) => m[1]), ["referenceNo", "fullName", "city", "country"]);
  assert.match(shared, /export type DrawPoolEntry = \[tripId: string, name: string, city: string, country: string\];/);
  // The screen asks for the public view itself, so even an admin's laptop shows no number on the TV.
  const screen = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(screen, /`\$\{API\}\/board\/\?mode=\$\{mode\}&view=screen`/);
  assert.match(screen, /`\$\{API\}\/pool\/\?mode=\$\{mode\}`/);
  assert.match(screen, /body: JSON\.stringify\(\{ mode, requestId: id, view: "screen" \}\)/);
  assert.doesNotMatch(screen, /phone/i);
});

test("who is in the draw: everyone who applied, not spam or deleted, once per mobile number, not already drawn in this mode", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const pool = /const pool = \(mode: DrawMode, drawn = true\) => Prisma\.sql`([\s\S]*?)`;/.exec(server);
  assert.ok(pool, "the pool is one query");
  const q = pool[1];
  assert.match(q, /SELECT DISTINCT ON \(COALESCE\(a\."customerKey", a\."id"\)\)/);
  assert.match(q, /WHERE a\."status" NOT IN \('spam', 'deleted'\)\$\{drawn \? notDrawn\(mode\) : Prisma\.empty\}/);
  assert.doesNotMatch(q, /hasPassport|businessStatus|referralCode|referrerId/, "no answer keeps anyone out (2026-11-30)");
  const notDrawn = /const notDrawn = \(mode: DrawMode\) => Prisma\.sql`([\s\S]*?)`;/.exec(server);
  assert.ok(notDrawn);
  assert.match(notDrawn[1], /NOT EXISTS \([\s\S]*d\."mode" = \$\{mode\}[\s\S]*b\."customerKey" = a\."customerKey"/);
  // Earlier draws are left out of it only where the draw's table is missing, so nobody can have been drawn: the
  // count and the list there, and nowhere else.
  assert.equal(server.match(/\(mode, false\)/g).length, 2);
  assert.match(server, /SELECT count\(\*\)::int AS n FROM \(\$\{pool\(mode, false\)\}\) p/);
  assert.match(server, /if \(!isMissingTable\(e\)\) throw e;\s*ready = false;\s*\[cols\] = await prisma\.\$queryRaw<PoolArrays\[\]>\(poolArrays\(mode, false\)\);/);
  // The Trip IDs a draw chooses from are the whole pool's (2026-11-30: no group for any seat).
  assert.match(server, /const poolTripIds = \(mode: DrawMode\) => Prisma\.sql`SELECT array_agg\(p\."referenceNo"\) FROM \(\$\{pool\(mode\)\}\) p`;/);
  assert.doesNotMatch(server, /FIRST_GROUP|seatFromFirstGroup|BETWEEN/);
});

test("a draw: one at a time under the draw's lock, once per press, chosen by the system's cryptographic random numbers", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const draw = /export async function drawOne[\s\S]*?\n\}/.exec(server)[0];
  assert.match(server, /const DRAW_LOCK = Prisma\.sql`SELECT 1 AS locked FROM pg_advisory_xact_lock\(hashtext\('affhan-trip-lucky-draw'\)\)`;/);
  const lock = draw.indexOf("await tx.$queryRaw(DRAW_LOCK);");
  const again = draw.indexOf(`WHERE "requestId" = \${requestId}`);
  const choose = draw.indexOf("crypto.randomInt(everyone.length)");
  assert.ok(lock > 0 && again > lock && choose > again, "the lock, then the same press answered, then a choice");
  assert.doesNotMatch(draw, /Math\.random/);
  // This press's draw read after the lock: a press already answered draws nobody.
  assert.match(draw, /SELECT \(SELECT "id" FROM "TripDraw" WHERE "requestId" = \$\{requestId\} LIMIT 1\) AS "done", \$\{heldNow\(mode\)\} AS "held"`;\s*if \(done\) return \{ ok: true, id: done, again: true \};/, "never anyone already drawn");
  assert.match(draw, /const everyone = \(tripIds \?\? \[\]\)\.sort\(compareTripIds\);/, "in the list's own order");
  assert.match(draw, /createHash\("sha256"\)\.update\(everyone\.join\("\\n"\)\)/);
  assert.match(draw, /clock_timestamp\(\) AT TIME ZONE 'UTC'/, "dated after the lock, in the order drawn");
  // The application drawn is the one with the Trip ID chosen (Trip IDs are unique), exactly one, or nothing is written.
  assert.match(draw, /FROM "TripApplication" a WHERE a\."referenceNo" = \$\{chosen\}`;\s*if \(inserted !== 1\) throw /);
  assert.match(read(`${API}/draw/route.ts`), /const PRESS = \/\^\[0-9a-f\]\{8\}-/);
});

// 2026-11-27, the owner: "even im a admin if i want to test in live draw also ... we wanted to test on live too but it
// show the draw person is the winner". Clear takes away every draw of the mode shown, live too, under the draw's lock;
// never the other mode's; and the TV starts its numbering again.
test("Clear takes one mode's draws, live or rehearsal, never the other's", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const fn = server.slice(server.indexOf("export async function clearDraws("), server.indexOf("export async function drawModeOf("));
  assert.match(fn, /await tx\.\$queryRaw\(DRAW_LOCK\);\s*return tx\.\$executeRaw`DELETE FROM "TripDraw" WHERE "mode" = \$\{mode\}`;/);
  assert.equal((server.match(/DELETE FROM "TripDraw"/g) ?? []).length, 1, "the one delete of draws");
  const route = read(`${API}/clear/route.ts`);
  assert.match(route, /if \(!isDrawMode\(mode\)\) return NextResponse\.json\(\{ error: "Which draw: live or rehearsal\?" \}, \{ status: 400 \}\);/, "only live or rehearsal");
  assert.match(route, /export async function DELETE\(/);
  assert.doesNotMatch(route, /export async function (GET|POST|PUT|PATCH)\(/);
  const board = read("src/components/admin/LuckyDrawBoard.tsx");
  assert.match(board, /fetch\(`\/api\/admin\/lucky-draw\/clear\/\?mode=\$\{which\}`, \{ method: "DELETE", cache: "no-store" \}\)/);
  assert.match(board, /\{mode === "live" \? "Clear live draw" : "Clear rehearsal"\}/);
  assert.match(board, /confirm=\{mode === "live" \? "Clear live draw" : "Clear rehearsal"\}\s*danger/, "asked first, in the console's own window");
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(wall, /if \(\(newest\?\.number \?\? 0\) < seen\.current\) \{\s*seen\.current = newest\?\.number \?\? 0;\s*void fetchPool\(\);\s*\}/);
});

test("the TV page stands outside the console's layout, so its session countdown never covers the screen", () => {
  assert.ok(fs.existsSync(new URL("../../src/app/admin/draw-screen/page.tsx", import.meta.url)));
  assert.ok(!fs.existsSync(new URL("../../src/app/admin/(console)/draw-screen", import.meta.url)));
  const page = read("src/app/admin/draw-screen/page.tsx");
  assert.match(page, /robots: \{ index: false, follow: false \}/);
});

test("the draw's table is an addition only, and a draw can never lose the application it names", () => {
  const sql = fs.readFileSync(new URL("../../prisma/migrations/20261110120000_trip_lucky_draw/migration.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /^\s*(DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/im, "no statement that removes or changes rows");
  assert.doesNotMatch(sql, /\b(DROP COLUMN|ALTER COLUMN|RENAME)\b/i);
  // Its one ALTER only adds the new table's own key.
  assert.deepEqual([...sql.matchAll(/ALTER TABLE "(\w+)" (\w+)/g)].map((m) => `${m[1]} ${m[2]}`), ["TripDraw ADD"]);
  assert.match(sql, /CREATE TABLE "TripDraw"/);
  assert.match(sql, /CREATE UNIQUE INDEX "TripDraw_requestId_key"/);
  assert.match(sql, /CREATE UNIQUE INDEX "TripDraw_mode_number_key"/);
  assert.match(sql, /REFERENCES "TripApplication"\("id"\) ON DELETE RESTRICT/);
  assert.match(fs.readFileSync(new URL("../../prisma/schema.prisma", import.meta.url), "utf8"), /application\s+TripApplication @relation\(fields: \[applicationId\], references: \[id\], onDelete: Restrict\)/);
});

test("no live draw while applications are open: a localhost (always open) on the live database can only rehearse", () => {
  const route = read(`${API}/draw/route.ts`);
  const refuse = route.indexOf(`if (mode === "live" && applicationWindow() !== "closed") {`);
  assert.ok(refuse > 0 && refuse < route.indexOf("await drawOne("), "refused before anyone is drawn");
  assert.match(route, /reason: "applications_open" \},\s*\{ status: 409 \}/);
  assert.match(read("src/lib/trip-application.ts"), /if \(process\.env\.NODE_ENV !== "production"\) return "open";/);
  const screen = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(screen, /const early = mode === "live" && !!board\?\.applicationsOpen;/);
  assert.match(screen, /disabled=\{drawing \|\| access !== "ok" \|\| !ready \|\| notReady \|\| empty \|\| early\}/);
});

test("the trip's Privacy Policy says what the draw's screen shows, and what it never does", () => {
  const text = JSON.stringify(TRIP_PRIVACY.sections.find((x) => x.n === 12));
  assert.match(text, /The five winners are drawn live, in front of an audience, on a screen\./);
  assert.doesNotMatch(text, /waiting list|reserve/i);
  assert.match(text, /each applicant's name, city and country/);
  assert.match(text, /Each person drawn is then shown with their name, city, country and Trip ID\. Mobile numbers, identity documents and passport answers are never shown on it\./);
  // 2026-12-01, the morning of the draw: the winners are listed on the trip's page with the same details.
  assert.match(text, /The winners are also listed on the Free China Business Trip page of Affhan's website, with their name, city, country and Trip ID\./);
  assert.equal(TRIP_PRIVACY.updated, "1 December 2026");
  // The trip's legal pages' date in the sitemap: moved on 2026-11-30 (clause 3 became everyone; section 12 the Trip ID
  // of each person drawn), and on 2026-12-01 (section 12: the winners listed on the trip's page).
  assert.match(fs.readFileSync(new URL("../../src/app/sitemap.ts", import.meta.url), "utf8"), /chinaTripLegal: '2026-12-01'/);
  assert.match(JSON.stringify(TRIP_PRIVACY.sections.find((x) => x.n === 3)), /The random-selection system is used to randomly select five winners from the eligible applicant pool\./);
});

// 2026-11-25 the owner had every Trip ID taken off the TV ("trip id kaata vendam"); 2026-11-30: "show trip id in the
// revealing instead of seat number ... same as before ... the lucky draw set on above dont touch ... we keep A ... show
// the trip id in bottom". So the person drawn shows their Trip ID as the reveal's first detail and in their seat, as
// until 2026-11-25; the wall's tickets (their stub the AFFHAN A), the pass, the tag and the words read out carry none.
test("the TV shows the Trip ID of the person drawn, in the reveal and in their seat, and never on the wall's tickets", () => {
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  // Found by a pattern, never by its line breaks: a checkout can have the file in CRLF.
  const at = wall.search(/return \(\s*<div\s+ref=\{rootRef\}/);
  const jsx = wall.slice(at);
  assert.ok(at > 0 && jsx.length > 1000, "the screen's markup found");
  // (read() strips comments, so the JSX comment between the two lines arrives as "{}")
  assert.match(jsx, /<p className="lw-seat-meta">\{fromOf\(c\.city, c\.country\)\}<\/p>\s*(?:\{\}\s*)?<p className="lw-seat-id">\{c\.tripId\}<\/p>/, "a filled seat: the Trip ID under the city");
  assert.equal((jsx.match(/tripId/g) ?? []).length, 1, "and nowhere else in the screen's markup");
  assert.doesNotMatch(wall, /Trip ID \$\{/, "nor in the words read out for a screen reader");
  const css = fs.readFileSync(new URL("../../src/components/lucky-draw/wall/wall.css", import.meta.url), "utf8");
  assert.match(css, /grid-template-areas: "\. stub" "name stub" "meta stub" "id stub" "\. stub";/);
  assert.match(css, /\.lw-seat\[data-filled\] \.lw-seat-id \{\s*grid-area: id;/);
  const faces = read("src/components/lucky-draw/wall/faces.ts");
  const face = faces.slice(faces.indexOf("export function drawFace("), faces.indexOf("export function drawBack("));
  assert.doesNotMatch(face, /e\[0\]/, "a ticket's face never draws its entry's Trip ID");
  assert.match(face, /bodoniText\(ctx, "A", mid - /, "its stub: the AFFHAN A");
  assert.doesNotMatch(faces, /tripId|TRIP-26/, "the pass, the tag, the envelope, the pack: no Trip ID");
  const stage = read("src/components/lucky-draw/wall/stage.ts");
  assert.match(stage, /if \(ctx\) drawPlate\(ctx, "Trip ID", card\.tripId, "", this\.opts\.fonts\);/, "the reveal's first detail: their Trip ID");
  assert.equal((stage.match(/drawPlate\([^;]*tripId/g) ?? []).length, 1, "and no other detail");
  assert.doesNotMatch(stage, /drawTag\([^;]*tripId/);
  assert.match(stage, /\["Trip ID", "TRIP-26-00000", ""\]/, "the plate made ready as the screen opens is a Trip ID's");
  assert.doesNotMatch(read("src/components/lucky-draw/wall/board.ts"), /tripId/);
});

// 2026-11-30, the day before the draw, the owner: "there is no waiting list only 5 winners thats it so remove the
// waiting list feature and option only 5 winners thats it". Five seats and nothing after them: the server draws nobody
// once five hold a seat, never undoes a release into a sixth, the TV and the console offer nothing more ("Draw
// complete"), everyone drawn is a Winner on the screen, and the Terms keep no reserve applicants: a place a winner
// cannot take may be drawn again, which is what Can't take part does.
test("five winners and no more: no waiting list on the server, the TV, the console or in the Terms", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const draw = server.slice(server.indexOf("export async function drawOne("), server.indexOf("export async function releaseDraw("));
  const dedupe = draw.indexOf("if (done) return { ok: true, id: done, again: true };");
  const full = draw.indexOf(`if (held >= DRAW_SEATS) return { ok: false, reason: "complete" };`);
  const choose = draw.indexOf("crypto.randomInt(everyone.length)");
  assert.ok(dedupe > 0 && full > dedupe && choose > full, "the same press is answered first, then a complete draw refused, before anyone is chosen");
  assert.match(draw, /SELECT \(SELECT "id" FROM "TripDraw" WHERE "requestId" = \$\{requestId\} LIMIT 1\) AS "done", \$\{heldNow\(mode\)\} AS "held"/);
  assert.match(server, /const heldNow = \(mode: DrawMode\) => Prisma\.sql`\(\s*SELECT count\(\*\)::int FROM "TripDraw" d JOIN "TripApplication" a ON a\."id" = d\."applicationId"\s*WHERE d\."mode" = \$\{mode\} AND d\."releasedAt" IS NULL AND a\."status" NOT IN \('spam', 'deleted'\)\)`;/);
  const restore = server.slice(server.indexOf("export async function restoreDraw("), server.indexOf("export async function clearDraws("));
  const lockAt = restore.indexOf("await tx.$queryRaw(DRAW_LOCK);");
  const fullAt = restore.indexOf(`if (held >= DRAW_SEATS) return "full";`);
  const undoAt = restore.indexOf('UPDATE "TripDraw" SET "releasedAt" = NULL');
  assert.ok(lockAt > 0 && fullAt > lockAt && undoAt > fullAt, "a restore into a sixth seat is refused, under the lock, before anything is undone");
  const drawRoute = read(`${API}/draw/route.ts`);
  assert.match(drawRoute, /if \(drawn\.reason === "complete"\) return NextResponse\.json\(\{ error: "All five winners have been drawn\.", reason: "complete" \}, \{ status: 409 \}\);/);
  const releaseRoute = read(`${API}/release/route.ts`);
  assert.match(releaseRoute, /if \(restored === "full"\) \{/);
  assert.match(releaseRoute, /reason: "full"[\s\S]{0,120}\{ status: 409,/);

  // Nothing of the waiting list anywhere in the draw's code, and nobody drawn is called anything but a winner.
  const files = [
    "src/lib/lucky-draw-shared.ts",
    "src/lib/server/lucky-draw.ts",
    "src/components/lucky-draw/wall/DrawWall.tsx",
    "src/components/lucky-draw/wall/stage.ts",
    "src/components/lucky-draw/wall/faces.ts",
    "src/components/lucky-draw/wall/grand.ts",
    "src/components/lucky-draw/wall/board.ts",
    "src/components/admin/LuckyDrawBoard.tsx",
  ];
  for (const f of files) {
    assert.doesNotMatch(read(f), /waiting list|inWaitingList|waitingNo|nextRoundWords|roundName|seatMark|nextPlace|roundFull|(?<!Math)\.rounds?\b|packInks/i, f);
  }
  const stage = read("src/components/lucky-draw/wall/stage.ts");
  assert.match(stage, /if \(ctx\) drawPlate\(ctx, "Winner", card\.name\.toUpperCase\(\), "", this\.opts\.fonts\);/, "the climax: Winner and the name");
  assert.match(stage, /this\.grandPack = new GoldPack\(packInk\);/, "one pack, the Winner Pack");
  const faces = read("src/components/lucky-draw/wall/faces.ts");
  assert.match(faces, /passLabel\(ctx, fonts, `Winner · Lucky Draw \$\{year\}`, right, 146, "right"\);/);
  assert.match(faces, /medallion\(ctx, fonts, sx, 830, 94, year\);/);
  assert.match(faces, /bodoniCentred\(ctx, "Winner Pack", w \/ 2, 1000, 98, 2, fonts\);/);

  // The TV: "Draw complete" once all five are drawn, the button gone, and a press then draws nobody.
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(wall, /return n \? `Seat \$\{n\} next` : "Draw complete";/);
  assert.match(wall, /const complete = !!board && drawComplete\(board\);/);
  assert.match(wall, /\{!complete && \(\s*<>\s*<button\s+type="button"\s+className="lw-draw"/, "no Draw button once complete");
  assert.match(wall, /\{drawing \? "Drawing…" : "Draw"\}/, "the button only ever draws");
  assert.match(wall, /if \(busy\.current[^\n]*\) return;\s*(?:\{\}\s*)?if \(drawComplete\(board\)\) return;/, "a press once complete draws nobody");
  assert.match(wall, /<p className="lw-seats-title">The draw<\/p>/);
  // The console: Draw seat n, or Draw complete; nothing to start after it.
  const consoleBoard = read("src/components/admin/LuckyDrawBoard.tsx");
  assert.match(consoleBoard, /\{upNext === null \? \(\s*<span[^>]*>Draw complete: all \{DRAW_SEATS\} winners drawn<\/span>/);
  assert.match(consoleBoard, /Draw seat \{upNext\}/);
  assert.doesNotMatch(consoleBoard, /setStarted|Start round|Start waiting|Continue waiting/);

  // The Terms: five winners, no reserve applicants; a place a winner cannot take may be drawn again.
  const terms = JSON.stringify(TRIP_TERMS);
  assert.doesNotMatch(terms, /reserve|waiting list/i);
  const clause = (n) => JSON.stringify(TRIP_TERMS.sections.find((x) => x.n === n));
  assert.match(clause(4), /If a selected winner cannot complete the verification or cannot participate, Affhan may draw that place again, through the same random-selection process, from the applicants still in the selection\./);
  assert.match(clause(6), /Affhan may cancel that participant's selection and draw that place again in the same way\./);
  assert.match(clause(13), /If a selected winner voluntarily withdraws, Affhan may draw their place again in the same way\./);
  assert.doesNotMatch(JSON.stringify(TRIP_PRIVACY), /reserve applicant|waiting list/i);
});

test("the console has its row, under Free China Trip", () => {
  const rail = read("src/components/admin/rail-sections.ts");
  assert.match(rail, /\{ key: "lucky-draw", href: "\/admin\/lucky-draw\/", label: "Lucky draw", icon: Ticket \}/);
});

// 2026-11-22, the owner, over a picture of the TV with "8,115 applicants in the draw" boxed: "dont show the number of
// users in draw". Neither screen says how many are in the draw: not at rest, and not beside a draw just made.
// 2026-11-30, the owner: "dont make the 1 to 3 users as 1 to 1500 ... make this is random draw so true only": every seat
// of every round is drawn from everyone in the draw, as the Terms say, with no group for any seat (seats 1 to 3 had
// been drawn from the first 1,540 applications since 2026-11-23).
test("every seat is drawn from everyone in the draw, exactly as the Terms say", () => {
  const server = read("src/lib/server/lucky-draw.ts");
  const draw = server.slice(server.indexOf("export async function drawOne("), server.indexOf("export async function releaseDraw("));
  const lock = draw.indexOf("await tx.$queryRaw(DRAW_LOCK);");
  const pool = draw.indexOf("${poolTripIds(mode)}");
  const choose = draw.indexOf("crypto.randomInt(everyone.length)");
  assert.ok(lock > 0 && pool > lock && choose > pool, "the lock, then everyone in the draw, then the choice");
  assert.doesNotMatch(draw, /seatOfNextDraw|seatFromFirstGroup|FIRST_GROUP/);
  assert.match(draw, /const poolHash = crypto\.createHash\("sha256"\)\.update\(everyone\.join\("\\n"\)\)\.digest\("hex"\);/, "the fingerprint is of everyone drawn from");
  for (const name of ["releaseDraw", "restoreDraw"]) {
    const fn = server.slice(server.indexOf(`export async function ${name}(`));
    assert.match(fn.slice(0, 600), /await tx\.\$queryRaw\(DRAW_LOCK\);/, `${name} waits for a draw being made`);
  }
  const shared = read("src/lib/lucky-draw-shared.ts");
  assert.doesNotMatch(shared, /FIRST_GROUP|seatFromFirstGroup|inFirstGroup|seatOfNextDraw|1,540|1540/);
  // What the Terms say is what is done: all five from everyone, equal in every draw, and no count anywhere.
  const terms = JSON.stringify(TRIP_TERMS.sections.find((x) => x.n === 3));
  assert.match(terms, /All five places are drawn from everyone entered\. In every draw, every applicant still in the selection has an equal chance of being selected\./);
  assert.match(terms, /The list of entrants is entered into an automated random-selection system, which selects each winner at random using a secure random number generator\./);
  assert.doesNotMatch(terms, /1,540|first 1|Three of the five places|randomly shuffled|\d{3,}/, "no group, no count, and no shuffle the system does not do");
  assert.equal(TRIP_TERMS.updated, "30 November 2026");
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.doesNotMatch(wall, /drawFrom\(|inFirstGroup|seatFromFirstGroup/, "the light runs over everyone on the wall");
  assert.doesNotMatch(read("src/components/lucky-draw/wall/stage.ts"), /drawFrom|\bgroup:|r\.group/, "and the wall has no way to swap in a group");
  assert.doesNotMatch(read(`${API}/draw/route.ts`), /empty_first/);
});

test("the TV never says how many are in the draw", () => {
  const screen = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.doesNotMatch(screen, /applicants|poolSize\)|count\.format|setListed|listed \?\?|inDraw|inList/);
  assert.match(screen, /\? \{ text: `Drawn at random · \$\{AT\.format\(new Date\(card\.drawnAt\)\)\}` \}/);
  assert.match(screen, /: \{ text: "" \}\);/, "the wall at rest: no line");
});

// 2026-11-23, the owner, over the first screen (the list) showing on the TV: "this old ui is showing sometimes remove
// this from this project". The page fell back to it whenever the wall's first seconds were slow (a TV tab opened behind
// the console), the browser asked for reduced motion, or WebGL ran in software. Now the wall is the only screen: it
// never gives way for being slow, starts again when its WebGL is lost, and without WebGL at all says what to turn on.
test("the TV is the wall only: the list is gone, and nothing chooses another screen", () => {
  for (const gone of ["src/components/lucky-draw/DrawScreen.tsx", "src/components/lucky-draw/draw-screen.css", "src/components/lucky-draw/reel.ts"]) {
    assert.ok(!fs.existsSync(new URL(`../../${gone}`, import.meta.url)), `${gone} is gone`);
  }
  const show = read("src/components/lucky-draw/DrawShow.tsx");
  assert.doesNotMatch(show, /DrawScreen|engine|wallFits|prefers-reduced-motion|failIfMajorPerformanceCaveat|swiftshader/i);
  assert.match(show, /<DrawWall\s+key=\{run\}/, "a lost WebGL starts the wall again");
  assert.match(show, /if \(why === "webgl"\) \{\s*setNoWebgl\(true\);/, "no WebGL at all: what to turn on");
  assert.match(show, /if \(recent\.length > RESTARTS\) setNoWebgl\(true\);\s*else setRun\(\(n\) => n \+ 1\);/);
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.doesNotMatch(wall, /onSlow|"slow"/, "a slow start never gives the wall up");
  assert.match(wall, /onFail\?: \(why: "webgl" \| "lost"\) => void/);
  assert.doesNotMatch(read("src/components/lucky-draw/wall/stage.ts"), /onSlow|health\(/);
  assert.match(read("src/app/admin/draw-screen/page.tsx"), /<DrawShow mode=/);
});

// 2026-11-22, the owner: "click the selected candidate ... a right-side tab ... their full details ... documents if they
// have them". The console's Lucky draw opens Participants' own panel, read again from the admin-only route, the ID
// proof behind the admin's password lock as there; without New, Handled, Spam or Delete, which would take a winner's
// seat without a word (the page's "Can't take part" does that, and says so).
test("the console's Lucky draw: a name opens Participants' own panel, read again, without its status buttons", () => {
  const board = read("src/components/admin/LuckyDrawBoard.tsx");
  assert.match(board, /import \{ Detail as ApplicationPanel, DetailWaiting as ApplicationWaiting, type Application \} from "@\/components\/admin\/TripApplicationsBoard";/);
  assert.match(board, /fetch\(`\/api\/admin\/trip-applications\/\$\{openedId\}\/`, \{ cache: "no-store" \}\)/);
  assert.match(board, /<ApplicationPanel a=\{application\} lead=\{opened\.lead\} onClose=\{\(\) => setOpened\(null\)\} \/>/);
  assert.match(board, /const openPerson = \(c: DrawCardFull\) => openApplication\(c\.applicationId, c\.name, c\.tripId, drawRows\(c, mode\)\);/, "a drawn name opens with the draw's own lines");
  assert.doesNotMatch(board, /<ApplicationPanel[^>]*onStatus/, "no status buttons from the draw's page");
  assert.equal((board.match(/<Person c=\{c\} onOpen=\{openPerson\} \/>/g) ?? []).length, 3, "every name: the five seats, anyone drawn without a seat, those who can't take part");
  const panel = read("src/components/admin/TripApplicationsBoard.tsx");
  assert.match(panel, /\{onStatus && \(\s*<div className="flex flex-wrap items-center gap-1\.5 text-\[12\.5px\]">/);
  assert.match(panel, /\.\.\.\(onStatus \? \[\] : \[\["Status", STATUS_WORD\[a\.status as Status\] \?\? a\.status\] as \[string, React\.ReactNode\]\]\),/);
  assert.match(panel, /if \(a\.documents\?\.length\) answers\.push\(\["ID proof", <TripDocuments key="docs" documents=\{a\.documents\} \/>\]\);/);
  assert.match(panel, /<Detail a=\{openFull\} busy=\{busy\} onClose=\{\(\) => setOpenId\(null\)\} onStatus=\{\(s\) => void setStatus\(openFull\.id, s\)\} \/>/, "Participants keeps its buttons");
  const route = read("src/app/api/admin/trip-applications/[id]/route.ts");
  assert.match(route, /if \(!admin \|\| admin\.role !== "admin"\) return new NextResponse\("Unauthorized", \{ status: 401 \}\);/);
  assert.match(route, /documents: row\.documents\.map\(\(d\) => \(\{ id: d\.id, contentType: d\.contentType, size: d\.size, proof: idProofOfKey\(d\.key\) \}\)\)/, "never a file's key");
});

test("the console lists everyone in the draw: the pool itself, for the admin's own session only, every name opening their application", () => {
  // 2026-11-25, the owner: "show the overall run a business users in the lucky draw ... show the overall the list of
  // lucky draw set persons to see".
  const server = read("src/lib/server/lucky-draw.ts");
  assert.match(server, /export async function drawPeople\(mode: DrawMode\): Promise<\{ ready: boolean; people: DrawPerson\[\] \}>/);
  assert.match(server, /FROM \(\$\{pool\(mode, drawn\)\}\) p JOIN "TripApplication" a ON a\."id" = p\."id"/, "exactly who the draw holds, by its own query");
  const route = read("src/app/api/admin/lucky-draw/people/route.ts");
  assert.match(route, /const admin = await consoleAdmin\(\);\s*if \(!admin\) return new NextResponse\("Unauthorized", \{ status: 401 \}\);/, "the admin's own session");
  assert.doesNotMatch(route, /drawActor/, "never the TV's pass: this list has mobile numbers");
  assert.match(route, /"Cache-Control": "no-store"/);
  assert.doesNotMatch(read("src/app/api/admin/lucky-draw/pool/route.ts"), /drawPeople/, "the TV's list stays without them");
  const board = read("src/components/admin/LuckyDrawBoard.tsx");
  assert.match(board, /fetch\(`\/api\/admin\/lucky-draw\/people\/\?mode=\$\{which\}`, \{ cache: "no-store" \}\)/);
  assert.match(board, /onClick=\{\(\) => openApplication\(p\.id, p\.name, p\.tripId, \[\["Lucky draw", mode === "live" \? "In the draw, not drawn yet" : "In the rehearsal draw, not drawn yet"\]\]\)\}/);
  assert.match(board, /\{label === "In the draw" && board\.poolSize > 0 && \(\s*<button type="button" onClick=\{showPeople\}/, "opened from the count itself");
  // Everyone at once (the owner: "dont show show more show everything at once itself"), rows off screen left to the
  // browser to skip.
  assert.match(board, /\{matches\.map\(\(p\) => \(/);
  assert.doesNotMatch(board, /matches\.slice\(|Show \{count\.format|PEOPLE_PAGE/);
  assert.match(board, /\[content-visibility:auto\]/);
});

test("everyone who applied is in the draw, whatever they answered and however they applied, as the Terms say", () => {
  // From 2026-11-10 to 2026-11-30 answers kept people out (a valid passport; from 2026-11-25 to 2026-11-27 also "Yes, I
  // run a business" and no employee's link); 2026-11-30, the owner: "all the 11196 users on the lucky draw".
  const server = read("src/lib/server/lucky-draw.ts");
  assert.doesNotMatch(server, /hasPassport|businessStatus|"referralCode" IS NULL|"referrerId" IS NULL/);
  const shared = read("src/lib/lucky-draw-shared.ts");
  assert.match(shared, /export const DRAW_POOL_RULE = "Everyone who applied, not marked spam or deleted, one chance per mobile number";/);
  assert.doesNotMatch(shared, /inTheDraw|DRAW_BUSINESS_STATUS|hasPassport/);
  const terms = JSON.stringify(TRIP_TERMS.sections.find((x) => x.n === 3));
  assert.match(terms, /All applications are first checked\. An application found to be invalid, such as spam or a duplicate, is not entered into the random selection\./);
  assert.match(terms, /Every other application received by the close of applications is entered, whatever its answers, including applications sent through a link shared by a member of the Affhan team\. Each person is entered once: where more than one application was sent with the same mobile number, only the first is entered\./);
  assert.doesNotMatch(terms, /valid passport|run a business|are not entered into the random selection/);
  // Their own page: everyone registered has a ticket in the draw; nothing of their answers is asked for it.
  const people = read("src/lib/trip-participants.ts");
  assert.doesNotMatch(people, /inDraw|hasPassport|referralCode|referrerId/);
  assert.match(read("src/components/TripRegistered/RegisteredExperience.tsx"), /const ticketIn = registered;/);
  const gate = read("src/components/TripLegal/ConsentGate.tsx");
  assert.match(gate, /\{ label: "Lucky draw", value: "Every valid application, once per mobile number", clause: 3 \},/);
  assert.doesNotMatch(gate, /LINK_FACT|viaLink|glanceFor|Not entered in the draw/);
  assert.equal(gate.match(/\{glance\.map\(/g).length, 2, "both of its glance lists");
  assert.doesNotMatch(read("src/components/TripApplication/ApplyExperience.tsx"), /viaLink=\{/);
});

// 2026-11-27, the owner: "we already make a lucky draw the person have to come in seat 5 he is already selected and a
// winner too"; then, of the ways it could be shown honestly, "3": seat 5 a real draw like the other four; and on
// 2026-11-29, of the way to give a seat that was left unused, "remove that". So every seat is drawn: the Terms give
// none and say all five are drawn, and no code can give one.
test("all five places are drawn, as the Terms say, and nothing in the code can give a seat before the draw", () => {
  const terms = JSON.stringify(TRIP_TERMS.sections.find((x) => x.n === 3));
  assert.doesNotMatch(terms, /already been given|four drawn winners|randomly selects the four/);
  assert.match(terms, /The five winners are selected through a digital random-selection process\./);
  assert.match(terms, /It randomly selects the five applicants as described above\./);
  const legal = read("src/components/TripLegal/LegalPage.tsx");
  assert.match(legal, /\{ label: "Selection", value: `\$\{TRIP_FACTS\.winners\} winners, by random draw`, n: 3 \},/);
  assert.match(legal, /<KeyFact label="By random draw" value=\{`\$\{TRIP_FACTS\.winners\} winners`\}/);
  assert.match(read("src/components/TripLegal/ConsentGate.tsx"), /\{ label: "Selection", value: `\$\{TRIP_FACTS\.winners\} winners, random draw`, clause: 3 \},/);
  // The server: every row it writes is a draw, chosen by crypto.randomInt from the seat's group; no other insert.
  const server = read("src/lib/server/lucky-draw.ts");
  assert.doesNotMatch(server, /"given"|GIVEN|notGiven|givenToCome|GivenSeat|poolSize === 0/);
  assert.equal((server.match(/INSERT INTO "TripDraw"/g) ?? []).length, 1, "one way a row is written: a draw");
  const draw = server.slice(server.indexOf("export async function drawOne("), server.indexOf("export async function releaseDraw("));
  assert.ok(draw.indexOf("crypto.randomInt(everyone.length)") < draw.indexOf('INSERT INTO "TripDraw"'), "chosen, then written");
  assert.doesNotMatch(read("src/lib/lucky-draw-shared.ts"), /GivenSeat|given:/);
  // The TV and the console: every seat as every other; the wall is everyone in the draw and the winners.
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.doesNotMatch(wall, /\.given\b|const who = |startGiven|GIVEN_HOLD_MS/);
  assert.match(wall, /card && phase === "drawn"\s*\? \{ text: `Drawn at random/);
  assert.match(read("src/components/lucky-draw/wall/drum.ts"), /export function wallOf\(pool: readonly DrawPoolEntry\[\], cards: readonly DrawCardPublic\[\]\): WallList \{/);
  const consoleBoard = read("src/components/admin/LuckyDrawBoard.tsx");
  assert.doesNotMatch(consoleBoard, /\.given|[Gg]iven before/);
  assert.match(consoleBoard, /\{c \? <Person c=\{c\} onOpen=\{openPerson\} \/> : <p className="flex-1 pt-0\.5 text-\[13\.5px\] text-\[#86868b\]">Open: the next draw takes it\.<\/p>\}/);
  assert.ok(!fs.existsSync(new URL("../lucky-draw/given-seat.test.mjs", import.meta.url)));
});

test("the TV's plate fits the screen the page really has, bars and all: measured, never vh alone", () => {
  // 2026-11-25, the owner's photo of the office TV: Chrome on its Android with the tab strip and address bar showing,
  // the seats cut off at the foot, as vh counts the browser's bars as hidden.
  const css = fs.readFileSync(new URL("../../src/components/lucky-draw/wall/wall.css", import.meta.url), "utf8");
  assert.match(css, /@supports \(height: 1dvh\) \{\s*\.lw \{\s*--u: min\(1dvw, 1\.7778dvh\);\s*\}\s*\}/);
  const wall = read("src/components/lucky-draw/wall/DrawWall.tsx");
  assert.match(wall, /return Math\.floor\(Math\.min\(w \/ 100, h \/ 56\.25\) \* 100\) \/ 100;/);
  assert.match(wall, /const w = Math\.min\(root\.clientWidth \|\| window\.innerWidth, window\.innerWidth\);/);
  assert.match(wall, /const h = Math\.min\(root\.clientHeight \|\| window\.innerHeight, window\.innerHeight\);/);
  assert.match(wall, /root\.style\.setProperty\("--u", `\$\{plateUnit\(w, h\)\}px`\)/);
  for (const hook of [/new ResizeObserver\(fit\)/, /window\.addEventListener\("resize", fit\)/, /window\.visualViewport\?\.addEventListener\("resize", fit\)/, /document\.addEventListener\("fullscreenchange", fit\)/]) {
    assert.match(wall, hook);
  }
  // The wall re-fits its rows to the view when only the plate changes.
  assert.match(read("src/components/lucky-draw/wall/stage.ts"), /if \(opts\.view\) this\.resizeWatch\.observe\(opts\.view\);/);
});
