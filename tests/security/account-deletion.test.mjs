// A customer deletes their own account, in the app or on /delete-account/ (2026-12-03: Google Play asks for both, and the
// Privacy Policy had promised deletion with no way to do it). lib/account-deletion.ts and POST /api/account/delete/.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/** A source file's code, its comments taken out. */
const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const schema = fs.readFileSync(new URL("../../prisma/schema.prisma", import.meta.url), "utf8");
/** How a model's link to MobileUser behaves when the account is deleted. */
const onDelete = (model) => {
  const body = schema.match(new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, "m"))?.[1] ?? "";
  return body.match(/MobileUser\??\s+@relation\([^)]*onDelete: (\w+)/)?.[1];
};

test("the route: the session's own account, confirmed, and a browser's request only from this site", () => {
  const route = read("src/app/api/account/delete/route.ts");
  assert.match(route, /export async function POST\(/);
  assert.doesNotMatch(route, /export async function (GET|DELETE|PUT|PATCH)\(/, "POST only: nothing a link or a prefetch could set off");
  assert.match(route, /mobileSessionOf\(request\)/);
  assert.match(route, /body\?\.confirm !== DELETE_CONFIRMATION/);
  assert.match(route, /!extractBearerToken\(request\) && !fromThisSite\(request\)/);
  assert.match(route, /sec-fetch-site/);
  assert.match(route, /deleteCustomerAccount\(session\.user\)/);
  assert.match(route, /clearSessionCookie\(NextResponse\.json\(\{ deleted: true \}\)\)/);
});

test("what goes: the account, its reset codes and its lockout rows, in one transaction; never a supplier's", () => {
  const lib = read("src/lib/account-deletion.ts");
  assert.match(lib, /prisma\.\$transaction\(\[/);
  assert.match(lib, /emailOtp\.deleteMany\(\{ where: \{ email, purpose: "PASSWORD_RESET" \} \}\)/);
  assert.match(lib, /loginAttempt\.deleteMany\(\{ where: \{ email: customerLoginKey\(email\) \} \}\)/);
  assert.match(lib, /mobileUser\.delete\(\{ where: \{ id: user\.id \} \}\)/);
  assert.doesNotMatch(lib, /SUPPLIER_|supplierLoginKey|inquiry\.|shipmentInquiry\.|tripApplication\./);
  assert.match(lib, /export const DELETE_CONFIRMATION = "DELETE"/);
});

test("the schema keeps the promise the policy makes: sign-ins and saved products go, requests stay", () => {
  for (const m of ["MobileSession", "ProductFavourite", "ProductView", "AccountChange", "MobileInquiry"]) assert.equal(onDelete(m), "Cascade", m);
  for (const m of ["Inquiry", "ShipmentInquiry", "TripApplication"]) assert.equal(onDelete(m), "SetNull", m);
});

test("the office deletes one on the customer's emailed request: admins only, the same deletion, asked first", () => {
  const route = read("src/app/api/admin/mobile-users/[id]/route.ts");
  const del = route.slice(route.indexOf("export async function DELETE("));
  assert.ok(del.length > 30, "a DELETE handler");
  assert.match(del, /admin\.role !== "admin"/);
  assert.match(del, /deleteCustomerAccount\(user\)/);
  const page = read("src/app/admin/(console)/users/[id]/page.tsx");
  assert.match(page, /<ConfirmDelete/);
  assert.match(page, /method: "DELETE"/);
});
