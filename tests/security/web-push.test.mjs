// The website's notifications and the update email (2026-12-04, the owner: "website panidu perfect taa", "elaru work
// aganum", then "Both" and "Only requests sent from now on"): a browser is signed up only by the website's own
// sign-in, from the website's own pages, for the account in use, and lives and ends with that sign-in; the server posts
// only to the browsers' push services; the service worker touches nothing but notifications; the browser and the email
// tell only requests sent from that evening; nothing logged names a browser; and the Privacy Policy says all of it,
// with the browser's parts kept out of the app's copy. The crypto, the rules and the email have their own tests
// (npm run test:push).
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

test("the route: the website's own sign-in, from its own pages, the session's own account, a subscription read strictly, a limit", () => {
  const route = read("src/app/api/web/push/route.ts");
  assert.match(route, /export async function GET\(\)/);
  assert.match(route, /export async function POST\(/);
  // No way to sign off (the owner, 2026-12-04: "turn off la kudutha summa summa off on panitu erupanga"): a customer
  // blocks them in the browser, and the next update finds the subscription gone and forgets it.
  assert.doesNotMatch(route, /export async function (DELETE|PUT|PATCH)\(/);
  assert.doesNotMatch(read("src/lib/server/web-push-subscriptions.ts"), /export async function forgetWebPush/);
  assert.match(route, /if \(!fromThisSite\(request\)\) return \{ refused:/, "a page elsewhere can't sign a browser up with the cookie");
  assert.match(route, /const site = request\.headers\.get\("sec-fetch-site"\);\s*if \(site\) return site === "same-origin";/);
  assert.match(route, /if \(!session \|\| session\.bearer\)/, "the app's Bearer has its own route");
  assert.match(route, /checkPushDeviceRateLimit\(session\.user\.id\)/);
  assert.match(route, /readSubscription\(read\.body\?\.subscription\)/);
  assert.match(route, /registerWebPush\(\{ \.\.\.subscription, sessionId: read\.sessionId, userId: read\.userId \}\)/, "the session names the account; the body never does");
  assert.match(route, /if \(!webPushConfigured\(\)\) return NextResponse\.json\(\{ error: "Notifications aren't available yet\." \}, \{ status: 503 \}\)/);
  assert.match(route, /NextResponse\.json\(\{ publicKey: webPushPublicKey\(\) \}/, "GET hands out the public half and nothing else");

  const status = read("src/app/api/web/push/status/route.ts");
  assert.match(status, /export async function POST\(/);
  assert.doesNotMatch(status, /export async function (GET|PUT|PATCH|DELETE)\(/, "the address never sits in a URL");
  assert.match(status, /if \(!session \|\| session\.bearer\)/);
  assert.match(status, /webPushIsOn\(\{ endpoint, userId: session\.user\.id, sessionId: session\.sessionId \}\)/, "on for this sign-in, the one it is sent through");
  assert.match(read("src/lib/server/web-push-subscriptions.ts"), /WHERE "endpoint" = \$\{browser\.endpoint\} AND "userId" = \$\{browser\.userId\} AND "sessionId" = \$\{browser\.sessionId\}/);
});

test("a browser lives and ends with its sign-in and its account, and one browser is one row", () => {
  const browser = model("WebPushSubscription");
  assert.match(browser, /endpoint\s+String\s+@unique/);
  assert.match(browser, /session\s+MobileSession\s+@relation\(fields: \[sessionId\], references: \[id\], onDelete: Cascade\)/);
  assert.match(browser, /user\s+MobileUser\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
  assert.match(model("MobileUser"), /webPushSubscriptions WebPushSubscription\[\]/);
  assert.match(model("MobileSession"), /webPushSubscriptions WebPushSubscription\[\]/);

  const sql = raw("prisma/migrations/20261204140000_web_push/migration.sql");
  assert.doesNotMatch(sql.replace(/ON (DELETE|UPDATE) CASCADE/g, ""), /\b(DROP|DELETE|TRUNCATE|UPDATE|ALTER TABLE "(?!WebPushSubscription"))\b/, "additions only");
  assert.match(sql, /CREATE TABLE "WebPushSubscription"/);
  assert.match(sql, /CREATE UNIQUE INDEX "WebPushSubscription_endpoint_key"/);
  assert.equal((sql.match(/ON DELETE CASCADE/g) ?? []).length, 2);

  const subscriptions = read("src/lib/server/web-push-subscriptions.ts");
  assert.match(subscriptions, /JOIN "MobileSession" s ON s\."id" = w\."sessionId" AND s\."userId" = w\."userId"/);
  assert.match(subscriptions, /s\."expiresAt" > now\(\)/, "an ended sign-in is never sent to, even before its row is gone");
  assert.match(subscriptions, /u\."accountStatus" = 'ACTIVE'/);
  assert.match(subscriptions, /ON CONFLICT \("endpoint"\) DO UPDATE/, "a browser already here moves to the sign-in that sent it");
  assert.match(subscriptions, /export const BROWSERS_PER_ACCOUNT = 10;/);
  assert.match(subscriptions, /if \(!pushEndpointAllowed\(endpoint\)\) return null;/);
});

test("the server posts only to the browsers' push services, never follows a redirect, and reads its key from Vercel alone", () => {
  const push = read("src/lib/server/web-push.ts");
  assert.match(push, /const PUSH_HOSTS = \["fcm\.googleapis\.com", "updates\.push\.services\.mozilla\.com", "web\.push\.apple\.com"\];/);
  assert.match(push, /const PUSH_HOST_SUFFIXES = \["\.notify\.windows\.com", "\.push\.apple\.com"\];/);
  assert.match(push, /if \(url\.protocol !== "https:" \|\| url\.username \|\| url\.password \|\| url\.port\) return false;/);
  assert.match(push, /if \(!pushEndpointAllowed\(subscription\.endpoint\)\) return "gone";/, "checked again as it sends");
  assert.match(push, /redirect: "error"/);
  assert.match(push, /signal: AbortSignal\.timeout\(SEND_TIMEOUT_MS\)/);
  assert.match(push, /process\.env\.WEB_PUSH_PRIVATE_KEY/);
  assert.doesNotMatch(raw("vercel.json"), /WEB_PUSH/);
  assert.doesNotMatch(raw("src/lib/web-push-client.ts"), /WEB_PUSH_PRIVATE_KEY|NEXT_PUBLIC/, "the browser gets the public half from the route, never an env");
});

test("the service worker shows notifications and opens this site's pages, and touches nothing else", () => {
  const sw = read("public/sw.js");
  assert.match(sw, /self\.addEventListener\("push",/);
  assert.match(sw, /self\.addEventListener\("notificationclick",/);
  assert.doesNotMatch(sw, /addEventListener\("fetch"|onfetch|caches\.|importScripts/, "no fetch handler, no cache, no other code: pages load as before");
  assert.match(sw, /return url\.origin === self\.location\.origin \? url\.pathname \+ url\.search : REQUESTS;/, "a press stays on affhan.com");
  // Registered only as a browser that allowed them is signed up: no page registers it on load.
  const registers = raw("src/lib/web-push-client.ts").match(/serviceWorker\.register\(/g) ?? [];
  assert.equal(registers.length, 1);
  assert.match(
    read("src/lib/web-push-client.ts"),
    /export function signUpBrowser\(key: string\): Promise<WebPushState> \{\s*signingUp \?\?= \(async \(\): Promise<WebPushState> => \{\s*const permission = await Notification\.requestPermission\(\);/,
    "the browser's question first, while the press is fresh; one sign-up at a time",
  );
  for (const file of ["src/app/layout.tsx", "src/components/ui/InquiryReceipt.tsx", "src/components/notifications/WebPushNote.tsx", "src/app/account/inquiries/page.tsx"]) {
    assert.doesNotMatch(raw(file), /serviceWorker\.register/, file);
  }
});

test("the browser and the email tell only requests sent from the owner's evening; the app's phones every request", () => {
  const news = read("src/lib/inquiry-news.ts");
  assert.match(news, /const widely = emailAndBrowserFor\(now\.createdAt\) && now\.user\?\.accountStatus === "ACTIVE";/);
  assert.match(news, /const browsers = widely && webPushConfigured\(\) \? await browsersOrNone\(now\.userId\) : \[\];/);
  assert.match(news, /const email = widely && now\.user\?\.email && canSendEmail\(\)\.ok \? now\.user\.email : null;/);
  assert.match(news, /const tokens = fcmConfigured\(\) \? await pushTokensOf\(now\.userId\) : \[\];/);
  assert.match(news, /if \(!phonesSent && !browsersSent && !emailed && !queued\) await giveBackTold\(inquiryId, news\.key, before\);/, "told once something reached them, or waits in the customer's email");
  assert.match(news, /if \(goneBrowsers\.length\) await forgetEndpoints\(goneBrowsers\);/);
  assert.match(read("src/lib/inquiry-news-rules.ts"), /export const EMAIL_AND_BROWSER_FROM = Date\.parse\("2026-12-04T20:00:00\+05:30"\);/);
  // The email goes through the one door, which never mails an address that bounced or complained.
  assert.match(news, /sendEmail\(\{\s*to: email,\s*\.\.\.inquiryUpdateEmail\(/);
  assert.match(read("src/lib/email.ts"), /prisma\.emailSuppression\.findUnique/);
});

test("the Submit Inquiry press: the browser asks where it never has, signs up again where it allowed, nothing where it blocked", () => {
  // The owner, 2026-12-04: "users ku on off kata venda nenaikura inquires just browser la katatum allow avalodha".
  const modal = read("src/components/ui/InquiryModal.tsx");
  assert.match(
    modal,
    /const handleInquirySubmit = \(e: React\.FormEvent\) => \{\s*e\.preventDefault\(\);\s*setSubmitNote\(null\);\s*signUpOnSubmit\(Boolean\(user\)\);\s*requireLogin\(/,
    "inside the press, before anything is awaited",
  );
  assert.match(modal, /if \(product && user && webPushSupported\(\)\) void webPushKey\(\);/, "the key is read while the form is filled in");
  const client = read("src/lib/web-push-client.ts");
  assert.match(client, /fromSubmit = null;\s*if \(!signedIn \|\| !knownKey \|\| !webPushSupported\(\)\) return;/, "signed in, with the key known: never a question whose yes could not be used");
  assert.match(client, /if \(permission === "denied"\) return;/, "a Block is the customer's, and stays");
  assert.match(client, /if \(permission === "default"\) \{\s*if \(askedOnThisPage\) return;\s*askedOnThisPage = true;\s*\}/, "asked once a page, never at every press");
  assert.match(client, /const started = signUpBrowser\(knownKey\);/, "a yes is acted on here, whatever is on screen by then");
  assert.match(
    client,
    /if \(subscription && madeWith\(subscription, key\) && \(await websiteHas\(subscription\.endpoint\)\)\) return "on";/,
    "already the website's for this sign-in: nothing written (60 sign-ups an hour, with the app's)",
  );
  assert.match(
    client,
    /if \(subscription\) await subscription\.unsubscribe\(\)\.catch\(\(\) => false\);\s*const fresh = await registration\.pushManager\.subscribe\(/,
    "otherwise a fresh one, sure to work: one the website let go of may be dead at its push service",
  );
  assert.match(client, /fetch\("\/api\/web\/push\/", \{\s*method: "POST"[\s\S]{0,120}body: JSON\.stringify\(\{ subscription: fresh\.toJSON\(\) \}\)/);
  // Where the browser allowed before, the account keeps them without a question (My Inquiries, the confirmation).
  assert.match(client, /export async function keepSignedUp\(\): Promise<WebPushState \| null> \{\s*if \(!webPushSupported\(\) \|\| Notification\.permission !== "granted"\) return null;/);
  assert.match(client, /window\.isSecureContext &&\s*"serviceWorker" in navigator &&\s*"PushManager" in window &&\s*"Notification" in window/);
});

test("no switch of ours anywhere: the confirmation says one line once signed up, My Inquiries says nothing", () => {
  const note = read("src/components/notifications/WebPushNote.tsx");
  assert.match(note, /\{"We'll let you know when our team replies\."\}/);
  assert.match(note, /if \(live && state === "on"\) setOn\(true\);/, "only once this browser is signed up");
  assert.match(
    note,
    /const state = fromSubmit \? await fromSubmit\.catch\(\(\): WebPushState => "off"\) : await keepSignedUp\(\);/,
    "signed in only after Submit: signed up here only where the browser allowed before, never asked",
  );
  assert.doesNotMatch(note, /Turn on|Turn off|<button|requestPermission/);
  assert.match(read("src/components/ui/InquiryReceipt.tsx"), /<WebPushNote \/>/);
  const page = read("src/app/account/inquiries/page.tsx");
  assert.doesNotMatch(page, /WebPushOffer|WebPushNote|Turn on|Turn off/);
  assert.match(page, /const listed = rows !== null && error === null;\s*useEffect\(\(\) => \{\s*if \(listed\) void keepSignedUp\(\);/, "a lost sign-up is put right, quietly, once the list shows the customer is signed in");
  assert.equal(fs.existsSync(new URL("../../src/components/notifications/WebPushOffer.tsx", import.meta.url)), false);
  assert.doesNotMatch(read("src/lib/web-push-client.ts"), /method: "DELETE"|turnOff|Turn on/);
});

test("the Privacy Policy says what the browser keeps, who delivers it, what it says, how long, and the update email", async () => {
  const { PRIVACY_POLICY, forApp, itemText } = await import("../../src/lib/site-legal.ts");
  const all = (doc) =>
    doc.sections
      .flatMap((s) => s.content.flatMap((b) => [b.p ?? "", b.h ?? "", b.after ?? "", ...(b.list ?? []).map((i) => itemText(i))]))
      .join("\n");
  const web = all(PRIVACY_POLICY);
  assert.match(web, /Notifications in your browser/);
  assert.match(web, /the address that your browser's push service gives your browser for them, and the keys that let only your browser read them/);
  assert.match(web, /Google's for Chrome, Microsoft's for Edge, Mozilla's for Firefox and Apple's for Safari/);
  assert.match(web, /They are only about your requests, never products or offers\./);
  assert.match(web, /When you send a request while signed in, your browser asks whether affhan\.com may send you notifications\./);
  assert.match(web, /To stop them, block notifications for affhan\.com in your browser's settings\./);
  assert.doesNotMatch(web, /Turn off|Turn on|turn its notifications off on|Turning notifications off/, "no switch of ours is promised");
  assert.match(web, /a small script \(a service worker\) that shows them/);
  assert.match(web, /A browser's notification address: until you sign out of the website in that browser or delete your account, or until the browser's push service says it is no longer in use/);
  assert.match(web, /Updates on your requests: when our team checks, confirms or closes a quote request you sent while signed in, or writes to you about it, an email to the email address on your account/);
  assert.match(web, /the notification addresses of your phones and browsers/);

  // The app's copy: the email (it is the app customers' too), never the browser's parts.
  const app = forApp(PRIVACY_POLICY)
    .sections.flatMap((s) => s.blocks.flatMap((b) => [b.text ?? "", ...(b.items ?? [])]))
    .join("\n");
  assert.match(app, /Updates on your requests:/);
  assert.doesNotMatch(app, /Notifications in your browser|service worker|push service|your browser asks whether affhan\.com/);
});
