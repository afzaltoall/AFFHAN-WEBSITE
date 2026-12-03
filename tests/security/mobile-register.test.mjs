// The app's sign-up, held to the website's rules (2026-12-03): the app's profile card asked "Add your full name" seconds
// after someone had typed it, because /api/mobile/auth/register/ kept only the joined name, and it checked a password's
// length alone and answered a taken email's unique index with a 500.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs
  .readFileSync(new URL("../../src/app/api/mobile/auth/register/route.ts", import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

test("both halves of the name are stored, and a single name from an older app still works", () => {
  assert.match(route, /firstName: firstName \|\| null/);
  assert.match(route, /lastName: lastName \|\| null/);
  assert.match(route, /\[firstName, lastName\]\.filter\(Boolean\)\.join\(" "\) \|\| text\(body\.name\)/);
});

test("the website's checks: the email's shape, the password rule, a taken email as a reason", () => {
  assert.match(route, /EMAIL_RE\.test\(email\)/);
  assert.match(route, /checkPasswordStrength\(password\)/);
  assert.match(route, /status: 409/);
  assert.match(route, /code === "P2002"/);
  assert.match(route, /hashPassword\(password\)/);
  assert.match(route, /platform: "APP"/);
});
