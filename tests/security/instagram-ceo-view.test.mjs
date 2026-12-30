// The CEO's view of the Instagram task (the owner, 2026-12-30: no admin access for the CEO, a link to open directly):
// /admin/ceo/instagram/<key>/ opens on the key alone, a key derived from AUTH_SECRET with a label of its own, and the
// page carries nothing a stranger holding the link must not see: no email, no password, no press that writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { instagramCeoKey, instagramCeoPath, isInstagramCeoKey } from "../../src/lib/instagram-ceo-token.ts";

const SECRET = "s".repeat(48);
const OTHER = "t".repeat(48);
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the key opens only under its own secret, and nothing else is a key", () => {
  const key = instagramCeoKey(SECRET);
  assert.match(key, /^[A-Za-z0-9_-]{43}$/, "256 bits of base64url: no guessing it");
  assert.equal(instagramCeoKey(SECRET), key, "the same on every request, so the console can show it");
  assert.ok(isInstagramCeoKey(key, SECRET));
  assert.ok(!isInstagramCeoKey(key, OTHER), "another secret (another deployment) opens nothing");
  assert.ok(!isInstagramCeoKey(key, null), "no secret, no page");
  assert.ok(!isInstagramCeoKey("", SECRET));
  assert.ok(!isInstagramCeoKey(null, SECRET));
  assert.ok(!isInstagramCeoKey(key.slice(0, -1), SECRET));
  assert.ok(!isInstagramCeoKey(`${key}x`, SECRET));
  assert.ok(!isInstagramCeoKey("x".repeat(5000), SECRET), "a huge one is refused before any work");
  assert.equal(instagramCeoPath(key), `/admin/ceo/instagram/${key}/`, "with its trailing slash");
});

test("the page asks for the key before reading anything, and a wrong one is a 404", () => {
  const page = read("src/app/admin/ceo/instagram/[key]/page.tsx");
  const check = page.indexOf("isInstagramCeoKey(");
  assert.ok(check > 0 && check < page.indexOf("instagramBoard()"), "the key is checked before the board is read");
  assert.match(page, /isInstagramCeoKey\(key, authSecretOrNull\(\)\)\) notFound\(\)/);
  assert.match(page, /index: false/, "never indexed");
  assert.match(page, /referrer: "no-referrer"/, "Instagram is never told the address, which holds the key");
  assert.match(page, /ceoViewOf\(/, "the board is cut down before it reaches the browser");
});

test("what reaches the browser: names, usernames and counts, never an email or a password", () => {
  const shared = read("src/lib/instagram-task-shared.ts");
  const cut = shared.slice(shared.indexOf("export function ceoViewOf"));
  const body = cut.slice(0, cut.indexOf("\n}\n"));
  assert.ok(body.length > 100);
  assert.doesNotMatch(body, /email|password|passwordSetAt/i, "the cut-down view names neither");
  const types = shared.slice(shared.indexOf("export type InstagramCeoAccount"), shared.indexOf("export function ceoViewOf"));
  assert.doesNotMatch(types, /\bemail\s*[:?]|passwordSetAt|"email"/, "no field for either");
  const view = read("src/components/instagram/CeoInstagramView.tsx");
  assert.doesNotMatch(view, /fetch\(|sendJson|method:\s*"(POST|PATCH|DELETE)"/, "the page writes nothing");
  assert.doesNotMatch(view, /\.email\b/);
  assert.match(view, /rel="noopener noreferrer"/, "a profile opens without the page's address");
});

test("the console shows the link only to an admin, on its own address", () => {
  const page = read("src/app/admin/(console)/instagram-task/page.tsx");
  assert.ok(page.indexOf('admin.role !== "admin"') < page.indexOf("ceoLink()"), "after the admin check");
  assert.match(page, /instagramCeoPath\(instagramCeoKey\(secret\)\)/);
});
