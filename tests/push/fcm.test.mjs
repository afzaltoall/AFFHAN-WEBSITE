// The website's own Firebase Cloud Messaging client (src/lib/server/fcm.ts), against a fake Google: a key signs the
// JWT the token endpoint is asked with, the access token is kept, each notification is one POST in FCM's HTTP v1
// shape, and only FCM's own word that a phone's token is dead forgets it. Run: npm run test:push
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const seen = { tokens: [], sends: [] };
let answer = () => ({ status: 200, body: { name: "projects/affhan-test/messages/1" } });
let server, base;

before(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/token") {
        seen.tokens.push(new URLSearchParams(raw));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ access_token: `access-${seen.tokens.length}`, expires_in: 3600, token_type: "Bearer" }));
        return;
      }
      seen.sends.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
      const { status, body } = answer(seen.sends.length);
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({
    type: "service_account",
    project_id: "affhan-test",
    private_key_id: "key-1",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "\\n"),
    client_email: "firebase-adminsdk@affhan-test.iam.gserviceaccount.com",
    token_uri: `${base}/token`,
  });
  process.env.FCM_ENDPOINT = base;
});

after(() => server.close());

const message = { title: "Wireless earbuds", body: "Our team has checked your request and will call you.", data: { kind: "inquiry", inquiryId: "i-1", userId: "u-1" }, tag: "inquiry-i-1" };

test("unset, nothing is configured and nothing is sent", async () => {
  const kept = process.env.FCM_SERVICE_ACCOUNT;
  process.env.FCM_SERVICE_ACCOUNT = "";
  const { fcmConfigured, sendPush } = await import("@/lib/server/fcm");
  assert.equal(fcmConfigured(), false);
  assert.equal(await sendPush("t".repeat(40), message), "failed");
  process.env.FCM_SERVICE_ACCOUNT = "{not json";
  assert.equal(fcmConfigured(), false, "an unreadable key is not a key");
  process.env.FCM_SERVICE_ACCOUNT = kept;
  assert.equal(seen.sends.length + seen.tokens.length, 0);
});

test("one notification: a signed JWT for an access token, then FCM's HTTP v1 message", async () => {
  const { fcmConfigured, sendPush } = await import("@/lib/server/fcm");
  assert.equal(fcmConfigured(), true);
  assert.equal(await sendPush("phone-token-0123456789-abcdefghijklmnop", message), "sent");

  const asked = seen.tokens[0];
  assert.equal(asked.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [h, c, s] = asked.get("assertion").split(".");
  const header = JSON.parse(Buffer.from(h, "base64url").toString());
  const claims = JSON.parse(Buffer.from(c, "base64url").toString());
  assert.deepEqual(header, { alg: "RS256", typ: "JWT", kid: "key-1" });
  assert.equal(claims.iss, "firebase-adminsdk@affhan-test.iam.gserviceaccount.com");
  assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(claims.aud, `${base}/token`);
  assert.equal(claims.exp - claims.iat, 3600);
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, "base64url")), "signed with the service account's key");

  const sent = seen.sends[0];
  assert.equal(sent.url, "/v1/projects/affhan-test/messages:send");
  assert.equal(sent.auth, "Bearer access-1");
  assert.deepEqual(sent.body, {
    message: {
      token: "phone-token-0123456789-abcdefghijklmnop",
      notification: { title: message.title, body: message.body },
      data: message.data,
      android: {
        priority: "HIGH",
        collapse_key: "inquiry-i-1",
        ttl: "1209600s",
        notification: { channel_id: "requests", tag: "inquiry-i-1", icon: "ic_stat_affhan", color: "#176579" },
      },
    },
  });
});

test("the access token is kept for the next notification", async () => {
  const { sendPush } = await import("@/lib/server/fcm");
  const tokensBefore = seen.tokens.length;
  assert.equal(await sendPush("phone-token-second-0123456789-abcdefgh", message), "sent");
  assert.equal(seen.tokens.length, tokensBefore, "no second sign-in");
  assert.equal(seen.sends.at(-1).auth, "Bearer access-1");
});

test("an access token refused once is renewed, and the notification sent with the new one", async () => {
  const { sendPush } = await import("@/lib/server/fcm");
  const start = seen.sends.length;
  answer = (n) => (n === start + 1 ? { status: 401, body: { error: { code: 401, status: "UNAUTHENTICATED", message: "Request had invalid authentication credentials." } } } : { status: 200, body: {} });
  assert.equal(await sendPush("phone-token-third-0123456789-abcdefghi", message), "sent");
  assert.equal(seen.sends.length, start + 2);
  assert.notEqual(seen.sends.at(-1).auth, seen.sends.at(-2).auth, "the retry carries a new access token");
  answer = () => ({ status: 200, body: {} });
});

test("only FCM's own word that a token is dead forgets the phone", async () => {
  const { sendPush, pushOutcomeOf } = await import("@/lib/server/fcm");
  const unregistered = { error: { code: 404, status: "NOT_FOUND", message: "Requested entity was not found.", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" }] } };
  answer = () => ({ status: 404, body: unregistered });
  assert.equal(await sendPush("phone-token-gone-0123456789-abcdefghij", message), "gone");

  assert.equal(pushOutcomeOf(400, { error: { code: 400, status: "INVALID_ARGUMENT", message: "The registration token is not a valid FCM registration token" } }), "gone");
  // A wrong key or project fails every send alike: never a reason to empty the list of phones.
  assert.equal(pushOutcomeOf(403, { error: { code: 403, status: "PERMISSION_DENIED", details: [{ errorCode: "SENDER_ID_MISMATCH" }] } }), "failed");
  assert.equal(pushOutcomeOf(404, { error: { code: 404, status: "NOT_FOUND", message: "Project not found" } }), "failed");
  assert.equal(pushOutcomeOf(400, { error: { code: 400, status: "INVALID_ARGUMENT", message: "Invalid value at 'message.android.notification.color'" } }), "failed");
  assert.equal(pushOutcomeOf(500, null), "failed");
  assert.equal(pushOutcomeOf(429, { error: { status: "RESOURCE_EXHAUSTED", details: [{ errorCode: "QUOTA_EXCEEDED" }] } }), "failed");
  answer = () => ({ status: 200, body: {} });
});

test("a key pasted as base64 works as the file itself does", async () => {
  const { fcmConfigured } = await import("@/lib/server/fcm");
  const kept = process.env.FCM_SERVICE_ACCOUNT;
  process.env.FCM_SERVICE_ACCOUNT = Buffer.from(kept).toString("base64");
  assert.equal(fcmConfigured(), true);
  process.env.FCM_SERVICE_ACCOUNT = kept;
});

test("a product suggestion: its picture, its own channel, normal priority, a day to arrive", async () => {
  const { sendPush } = await import("@/lib/server/fcm");
  answer = () => ({ status: 200, body: {} });
  assert.equal(
    await sendPush("phone-token-product-0123456789-abcdefgh", {
      title: "Picked for you in Casual Shoes",
      body: "Breathable leather loafers",
      image: "https://d1.cloudfront.example/fit-in/720x720/p.jpg",
      data: { kind: "product", productId: "42" },
      tag: "product",
      channel: "products",
      priority: "NORMAL",
      ttl: "86400s",
    }),
    "sent",
  );
  const m = seen.sends.at(-1).body.message;
  assert.deepEqual(m.notification, { title: "Picked for you in Casual Shoes", body: "Breathable leather loafers", image: "https://d1.cloudfront.example/fit-in/720x720/p.jpg" });
  assert.deepEqual(m.data, { kind: "product", productId: "42" });
  assert.deepEqual(m.android, { priority: "NORMAL", collapse_key: "product", ttl: "86400s", notification: { channel_id: "products", tag: "product", icon: "ic_stat_affhan", color: "#176579" } });
});
