// The app's notifications (2026-12-04, the owner: "we do the notifications"): a phone is signed up only by the app's
// own sign-in, for the account in use, and lives and ends with that sign-in; every change to what a customer reads
// is told once it has stood; nothing is logged that could identify a phone or say what it was told; and the Privacy
// Policy says all of it. Rules and the sender have their own tests (npm run test:push).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/** A source file's code, its comments taken out. */
const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const raw = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const schema = raw("prisma/schema.prisma");
const model = (name) => schema.match(new RegExp(`^model ${name} \\{([\\s\\S]*?)^\\}`, "m"))?.[1] ?? "";

test("the route: the app's Bearer sign-in only, the session's own account, a token that looks like one, a limit", () => {
  const route = read("src/app/api/mobile/push/route.ts");
  assert.match(route, /export async function POST\(/);
  assert.match(route, /export async function DELETE\(/);
  assert.doesNotMatch(route, /export async function (GET|PUT|PATCH)\(/);
  assert.match(route, /const session = await mobileSessionOf\(request\)/);
  assert.match(route, /!session \|\| !session\.bearer/, "the website's cookie never signs a phone up");
  assert.match(route, /checkPushDeviceRateLimit\(session\.user\.id\)/);
  assert.match(route, /readPushToken\(read\.body\?\.token\)/);
  assert.match(route, /sessionId: read\.sessionId, userId: read\.userId/, "the account and sign-in are the session's, never the body's");
  assert.match(route, /forgetPushDevice\(\{ token, userId: read\.userId \}\)/, "a phone can only take itself off its own account");
  assert.doesNotMatch(route, /console\.\w+\([^)]*token/i, "a token is never logged");
});

test("mobileSessionOf says which sign-in, and whether it came as the app's Bearer token", () => {
  const auth = read("src/lib/mobile-auth.ts");
  assert.match(auth, /return \{ user: session\.user, platform, sessionId: session\.id, bearer: bearer !== null \}/);
});

test("a phone lives and ends with its sign-in and its account, in the schema and the migration", () => {
  const device = model("AppPushDevice");
  assert.match(device, /token\s+String\s+@unique/, "one row a phone");
  assert.match(device, /session\s+MobileSession\s+@relation\(fields: \[sessionId\], references: \[id\], onDelete: Cascade\)/);
  assert.match(device, /user\s+MobileUser\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
  assert.match(model("InquiryNotice"), /inquiry\s+Inquiry\s+@relation\(fields: \[inquiryId\], references: \[id\], onDelete: Cascade\)/);
  assert.doesNotMatch(model("Inquiry"), /toldKey|notified/i, "Inquiry gains no column: the console's queries stay as they were");

  const sql = raw("prisma/migrations/20261204120000_app_notifications/migration.sql");
  assert.match(sql, /CREATE TABLE "AppPushDevice"/);
  assert.match(sql, /CREATE TABLE "InquiryNotice"/);
  assert.match(sql, /CREATE UNIQUE INDEX "AppPushDevice_token_key"/);
  assert.match(sql, /REFERENCES "MobileSession"\("id"\) ON DELETE CASCADE/);
  assert.match(sql, /REFERENCES "MobileUser"\("id"\) ON DELETE CASCADE/);
  assert.match(sql, /REFERENCES "Inquiry"\("id"\) ON DELETE CASCADE/);
  assert.doesNotMatch(sql, /\bDROP\b|ALTER TABLE "(Inquiry|MobileUser|MobileSession)"|^\s*(DELETE|UPDATE|TRUNCATE)\b/m, "additions only");
});

test("only live sign-ins of active accounts are sent to, and an account keeps at most a handful of phones", () => {
  const devices = read("src/lib/server/push-devices.ts");
  assert.match(devices, /s\."expiresAt" > now\(\)/);
  assert.match(devices, /u\."accountStatus" = 'ACTIVE'/);
  assert.match(devices, /ON CONFLICT \("token"\) DO UPDATE/, "a token already here moves to the sign-in that sent it");
  assert.match(devices, /export const DEVICES_PER_ACCOUNT = 10;/);
  assert.match(devices, /LIMIT \$\{DEVICES_PER_ACCOUNT\}/);
});

test("every change to what a customer reads is told, after the response, with time to do it", () => {
  assert.match(read("src/lib/inquiry-checked.ts"), /scheduleInquiryNews\(moved\);/, "every Handled that moves Received to Checked");
  const one = read("src/app/api/admin/inquiry/[id]/route.ts");
  assert.match(one, /scheduleInquiryNews\(\[updated\.id\]\);/, "the console's popup");
  // The settle (12 s), the email's minute and the sends run inside the request's after(): each route that can start one
  // has room for them.
  for (const route of ["src/app/api/admin/inquiry/[id]/route.ts", "src/app/api/admin/inquiry/route.ts", "src/app/api/employee/leads/status/route.ts"]) {
    assert.match(read(route), /export const maxDuration = 90;/, route);
  }
  const news = read("src/lib/inquiry-news.ts");
  assert.match(news, /after\(async \(\) =>/);
  assert.match(news, /setTimeout\(resolve, INQUIRY_NEWS_SETTLE_MS\)/);
  // One email for a customer's updates (the owner: "orae email mothama"): queued, then sent by the run of the latest
  // change, a minute after it, the whole queue taken in one step so no update is emailed twice.
  assert.match(news, /const queued = email \? await queueEmail\(customer, inquiryId, news\.key\) : false;/);
  assert.match(news, /email && !queued\s*\? sendEmail\(/, "alone at once only where Upstash can't hold it");
  assert.match(news, /setTimeout\(resolve, Math\.max\(0, quietFrom \+ INQUIRY_EMAIL_QUIET_MS - Date\.now\(\)\)\)/);
  assert.match(news, /if \(last <= quietFrom\) break;/, "sent only once the customer's requests have been left alone the minute");
  assert.match(news, /if \(last \+ INQUIRY_EMAIL_QUIET_MS > since \+ LAST_WAIT_MS\) return;/, "out of time, the later change's run sends");
  assert.match(news, /const LAST_WAIT_MS = 80_000;/, "inside the routes' 90 s, with room to send");
  assert.match(news, /upstash\.rename\(mailQueue\(userId\), taking\)/, "taken in one step");
  assert.match(news, /if \(!news \|\| !told \|\| news\.key !== queued\.get\(row\.id\)\) continue;/, "only what still stands");
  assert.match(news, /updates\.length === 1 \? inquiryUpdateEmail\(\{ name, \.\.\.updates\[0\] \}\) : inquiryUpdatesEmail\(\{ name, updates \}\)/);
  assert.match(
    news,
    /if \(!ids\.length \|\| !\(fcmConfigured\(\) \|\| webPushConfigured\(\) \|\| brevoConfigured\(\)\)\) return;/,
    "nothing at all before some way of telling is set up",
  );
  assert.match(news, /now\.status === "spam" \|\| now\.status === "deleted"/);
  assert.match(news, /statusUpdatedAt\.getTime\(\) > since/, "a later change sends, once it has stood");
  assert.match(news, /WHERE "InquiryNotice"\."toldKey" IS DISTINCT FROM EXCLUDED\."toldKey"/, "claimed once, so never sent twice");
});

test("nothing logged names a phone, a browser or an inbox, or says what it was told", () => {
  for (const file of [
    "src/lib/inquiry-news.ts",
    "src/lib/server/fcm.ts",
    "src/lib/server/push-devices.ts",
    "src/lib/server/web-push.ts",
    "src/lib/server/web-push-subscriptions.ts",
    "src/app/api/web/push/route.ts",
    "src/app/api/web/push/status/route.ts",
  ]) {
    const code = read(file);
    for (const call of code.match(/console\.\w+\([\s\S]*?\);/g) ?? []) {
      // How many phones and browsers is fine (tokens.length, browsers.length); a token, an address, the words, the
      // product or a key never.
      assert.doesNotMatch(
        call,
        /\$\{\s*(token|tokens|gone|email|endpoint|browser|subscription)\s*\}|\btoken\b(?!s\.length)|\bendpoint\b|\bp256dh\b|\bauth\b|news\.(title|body)|told\.words|statusNote|productName|private_?key/i,
        `${file}: ${call}`,
      );
    }
  }
});

test("FCM is reached only through the key the owner sets; the fake endpoint is the gate's alone", () => {
  const fcm = read("src/lib/server/fcm.ts");
  assert.match(fcm, /process\.env\.FCM_SERVICE_ACCOUNT/);
  assert.match(fcm, /process\.env\.FCM_ENDPOINT\?\.trim\(\) \|\| FCM/);
  assert.match(fcm, /const FCM = "https:\/\/fcm\.googleapis\.com";/);
  const vercel = raw("vercel.json");
  assert.doesNotMatch(vercel, /FCM_/);
});

test("the limit: per account, open when Upstash is down", async () => {
  const { LIMITS } = await import("../../src/lib/limit-policy.ts");
  assert.equal(LIMITS.pushDevice.per, "account");
  assert.equal(LIMITS.pushDevice.whenDown, "open");
});

test("the Privacy Policy says what notifications collect, who delivers them, what they say, and how long it is kept", async () => {
  const { PRIVACY_POLICY, itemText } = await import("../../src/lib/site-legal.ts");
  const text = PRIVACY_POLICY.sections
    .flatMap((s) => s.content.flatMap((b) => [b.p ?? "", b.h ?? "", b.after ?? "", ...(b.list ?? []).map((i) => itemText(i))]))
    .join("\n");
  assert.match(text, /Notifications in the app/);
  assert.match(text, /Firebase Cloud Messaging/);
  assert.match(text, /A phone's notification address: until you sign out of the app on it, turn its notifications off, or delete your account\./);
  assert.match(text, /the notification addresses of your phones and browsers, and the record of product suggestions sent to you/);
  // Product suggestions (2026-12-04; up to three a day since 2026-12-17): what they use, how often, what they show, and
  // how to turn them off alone.
  assert.match(text, /at most three a day: some like the products you have opened, saved or asked about in your account/);
  assert.match(text, /customers are opening and asking about most these days \(counted together, never who\)/);
  assert.match(text, /never a price/);
  assert.match(text, /What you type in the search box is not used: it stays on your phone\./);
  assert.match(text, /turn off product suggestions on their own \(in the app, Settings, then Product suggestions\)/);
  assert.match(text, /A record of the product suggestions sent to you: 180 days/);
  assert.match(text, /We do not show other companies' advertising, and we do not sell your information\./);
  assert.doesNotMatch(text, /never advertising or promotions/, "the promise the suggestions would break is gone with them");
  // Upstash (2026-12-05): it holds the updates waiting for the one email, and a supplier's last decision email, not
  // only the request counts it was first listed for.
  assert.match(text, /Upstash counts requests from each connection, to stop misuse\. It also holds an update on your request until it is emailed, usually about a minute, so that updates close together reach you in one email, and keeps the last status and reply emailed about each Supplier Centre application, so that the same email is never sent twice\./);
  assert.match(text, /Updates made within a minute of each other come together in one email\./);
  // Dated no earlier than this line (later changes move it on); site-legal.test.mjs holds the sitemap to the newest.
  assert.ok(Date.parse(`${PRIVACY_POLICY.updated} UTC`) >= Date.parse("5 December 2026 UTC"), PRIVACY_POLICY.updated);
});

test("product suggestions: the cron's own door and time, the catalogue's own filters, a record before each send", async () => {
  const route = read("src/app/api/cron/product-news/route.ts");
  assert.match(route, /const refused = refuseUnlessCron\(request\);\s*if \(refused\) return refused;/);
  assert.match(route, /export const maxDuration = 300;/);
  const cron = JSON.parse(raw("vercel.json")).crons.find((c) => c.path === "/api/cron/product-news/");
  assert.equal(cron?.schedule, "30 4,8,14 * * *", "10:00, 14:00 and 20:00 in India");

  const news = read("src/lib/server/product-news.ts");
  // As the catalogue shows them: no blocked category, no blocked name, no blocked product, a picture.
  assert.match(news, /blockedCategoryIdSet\(categories\)/);
  assert.match(news, /blockedProductIdList\(\)/);
  assert.match(news, /p\."isBlockedName" = false/);
  assert.match(news, /p\."imageUrl" IS NOT NULL AND p\."imageUrl" <> ''/);
  // Never one they opened, saved, asked about or were sent.
  assert.match(news, /const exclude = \[\.\.\.new Set\(\[\.\.\.rows\.map\(\(s\) => s\.productId\), \.\.\.sent\.map\(\(s\) => s\.productId\), \.\.\.blockedProducts\]\)\]/);
  // Nor the same product under another id (the same name).
  assert.match(news, /!seenNames\.has\(nameKey\(p\.name\)\)/);
  // Every pick, of every kind, through the catalogue's filters.
  assert.equal((news.match(/\$\{SHOWN\}/g) ?? []).length, 2, "the trending and similar queries");
  assert.match(news, /trendingRows\.filter\(shown\)/);
  assert.match(news, /popularPool: Pick\[\] = [\s\S]*?\.filter\(shown\)/);
  // Recorded first, only by the run that finds none within the gap and fewer than the day's three; given back when
  // nothing reached a phone.
  assert.match(news, /WHERE NOT EXISTS \(\s*SELECT 1 FROM "ProductNotice" WHERE "userId" = \$\{userId\} AND "sentAt" > now\(\) - make_interval\(mins => \$\{MIN_GAP_MINUTES\}::int\)/);
  assert.match(news, /\) < \$\{PER_DAY\}/);
  // Trending is counts only: no customer's id in it.
  assert.doesNotMatch(news.match(/const trendingRows[\s\S]*?TRENDING_DAYS,\s*\);/)[0], /userId/);
  assert.match(news, /DELETE FROM "ProductNotice" WHERE "id" = \$\{claim\}/);
  assert.match(news, /channel: ANDROID_PRODUCTS_CHANNEL/);
  assert.match(news, /if \(!dryRun && !fcmConfigured\(\)\) return report;/);
  // Only the products: nothing the customer typed reaches it (searches stay on the phone).
  assert.doesNotMatch(news, /search/i);
  for (const call of news.match(/console\.\w+\([\s\S]*?\);/g) ?? []) {
    assert.doesNotMatch(call, /userId|pick\.name|\.name\b|token/, call);
  }

  const notice = model("ProductNotice");
  assert.match(notice, /user\s+MobileUser\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
  const sql = raw("prisma/migrations/20261204130000_product_notices/migration.sql");
  assert.match(sql, /CREATE TABLE "ProductNotice"/);
  assert.match(sql, /REFERENCES "MobileUser"\("id"\) ON DELETE CASCADE/);
  assert.doesNotMatch(sql, /\bDROP\b|ALTER TABLE "(Inquiry|MobileUser|MobileSession|Product)"|^\s*(DELETE|UPDATE|TRUNCATE)\b/m);
});
