// The website's own Web Push (src/lib/server/web-push.ts): the encryption is RFC 8291's to the byte (its own worked
// example), a browser can read what it is sent, the VAPID signature checks out with the public key browsers are given,
// only the push services' own addresses are ever posted to, and each answer of a push service is read rightly.
// No network: fetch is a stand-in. Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const b64 = (text) => Buffer.from(text, "base64url");

// RFC 8291, section 5 and appendix A, copied from https://www.rfc-editor.org/rfc/rfc8291.txt.
const RFC = {
  plaintext: "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  header: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  ciphertext: "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
};

/** What a browser does with a message (RFC 8291 from the user agent's side), written apart from the server's code. */
function browserReads(body, uaPrivate, auth) {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const record = body.subarray(21 + idlen);
  assert.equal(rs, 4096);
  const ua = crypto.createECDH("prime256v1");
  ua.setPrivateKey(uaPrivate);
  const shared = ua.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const padded = Buffer.concat([decipher.update(record.subarray(0, record.length - 16)), decipher.final()]);
  assert.equal(padded[padded.length - 1], 0x02, "the last record ends with 0x02");
  return padded.subarray(0, padded.length - 1);
}

test("encryption: RFC 8291's worked example, to the byte", async () => {
  const { encryptForBrowser } = await import("@/lib/server/web-push");
  const body = encryptForBrowser(b64(RFC.plaintext), { p256dh: b64(RFC.uaPublic), auth: b64(RFC.auth) }, { salt: b64(RFC.salt), serverPrivateKey: b64(RFC.asPrivate) });
  assert.equal(body.length, 86 + b64(RFC.ciphertext).length);
  assert.equal(body.subarray(0, 86).toString("base64url"), RFC.header, "salt, record size 4096, and the sender's public key");
  assert.equal(body.subarray(86).toString("base64url"), RFC.ciphertext);
  assert.equal(browserReads(body, b64(RFC.uaPrivate), b64(RFC.auth)).toString(), "When I grow up, I want to be a watermelon");
});

test("encryption: a fresh browser reads what it is sent, and a one-off key and salt every time", async () => {
  const { encryptForBrowser } = await import("@/lib/server/web-push");
  const ua = crypto.createECDH("prime256v1");
  ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const message = Buffer.from(JSON.stringify({ title: "Wireless earbuds", body: "Our team has checked your request and will call you." }));
  const one = encryptForBrowser(message, { p256dh: ua.getPublicKey(), auth });
  const two = encryptForBrowser(message, { p256dh: ua.getPublicKey(), auth });
  assert.deepEqual(browserReads(one, ua.getPrivateKey(), auth), message);
  assert.notDeepEqual(one.subarray(0, 16), two.subarray(0, 16), "a new salt");
  assert.notDeepEqual(one.subarray(21, 86), two.subarray(21, 86), "a new key of ours");
  assert.throws(() => encryptForBrowser(message, { p256dh: Buffer.alloc(65, 1), auth }), "not a point a browser could make");
  assert.throws(() => encryptForBrowser(message, { p256dh: ua.getPublicKey(), auth: Buffer.alloc(8) }));
});

test("VAPID: the public key is worked out from the private one, and the signature checks out with it", async () => {
  const { vapidOf, vapidAuthorization } = await import("@/lib/server/web-push");
  const pair = crypto.createECDH("prime256v1");
  pair.generateKeys();
  const key = vapidOf(pair.getPrivateKey().toString("base64url"));
  assert.ok(key);
  assert.equal(key.publicKey, pair.getPublicKey().toString("base64url"));
  assert.equal(vapidOf("not a key"), null);
  assert.equal(vapidOf(Buffer.alloc(31, 7).toString("base64url")), null, "32 bytes, no fewer");

  const now = 1_800_000_000;
  const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc:def", key, now);
  const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(match, header);
  assert.deepEqual(JSON.parse(b64(match[1])), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(b64(match[2]));
  assert.equal(claims.aud, "https://fcm.googleapis.com", "the push service's origin, never its path");
  assert.equal(claims.exp, now + 12 * 60 * 60, "under the 24 hours allowed");
  assert.equal(claims.sub, "mailto:info@affhan.com");
  assert.equal(match[4], key.publicKey);
  const publicKey = crypto.createPublicKey({
    key: { kty: "EC", crv: "P-256", x: b64(match[4]).subarray(1, 33).toString("base64url"), y: b64(match[4]).subarray(33).toString("base64url") },
    format: "jwk",
  });
  assert.ok(crypto.verify("sha256", Buffer.from(`${match[1]}.${match[2]}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, b64(match[3])));
});

test("only the push services' own addresses are ever posted to", async () => {
  const { pushEndpointAllowed } = await import("@/lib/server/web-push");
  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/abc:APA91b",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
    "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB",
    "https://web.push.apple.com/QGq4ZYb",
  ]) {
    assert.equal(pushEndpointAllowed(ok), true, ok);
  }
  for (const no of [
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.example/fcm/send/abc",
    "https://evil.example/?fcm.googleapis.com",
    "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://127.0.0.1/push",
    "https://localhost/push",
    "https://notify.windows.com.evil.example/w",
    `https://fcm.googleapis.com/${"a".repeat(2100)}`,
    "not a url",
  ]) {
    assert.equal(pushEndpointAllowed(no), false, no);
  }
});

test("a browser's subscription is read strictly: a push service's address and two keys of the right size", async () => {
  const { readSubscription, readEndpoint } = await import("@/lib/server/web-push-subscriptions");
  const ua = crypto.createECDH("prime256v1");
  ua.generateKeys();
  const good = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", expirationTime: null, keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } };
  assert.deepEqual(readSubscription(good), { endpoint: good.endpoint, p256dh: good.keys.p256dh, auth: good.keys.auth });
  assert.equal(readSubscription({ ...good, endpoint: "https://evil.example/push" }), null);
  assert.equal(readSubscription({ ...good, keys: { ...good.keys, p256dh: Buffer.alloc(64, 4).toString("base64url") } }), null);
  assert.equal(readSubscription({ ...good, keys: { ...good.keys, auth: crypto.randomBytes(12).toString("base64url") } }), null);
  assert.equal(readSubscription({ ...good, keys: { ...good.keys, auth: "not/base64url" } }), null);
  assert.equal(readSubscription(null), null);
  assert.equal(readEndpoint(good.endpoint), good.endpoint);
  assert.equal(readEndpoint("https://evil.example/push"), null);
});

test("sending: one encrypted POST, the push service's word read rightly, never a redirect followed", async () => {
  const pair = crypto.createECDH("prime256v1");
  pair.generateKeys();
  const kept = process.env.WEB_PUSH_PRIVATE_KEY;
  const realFetch = globalThis.fetch;
  const ua = crypto.createECDH("prime256v1");
  ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const browser = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") };
  const message = { title: "Wireless earbuds", body: "Confirmed. Our team will be in touch about the next steps.", url: "/account/inquiries/", tag: "inquiry-1" };
  const seen = [];
  let answer = () => new Response(null, { status: 201 });
  globalThis.fetch = async (url, init) => {
    seen.push({ url, init });
    return answer();
  };
  try {
    const { sendWebPush, webPushConfigured, webPushPublicKey, topicOf } = await import("@/lib/server/web-push");
    process.env.WEB_PUSH_PRIVATE_KEY = "";
    assert.equal(webPushConfigured(), false);
    assert.equal(webPushPublicKey(), null);
    assert.equal(await sendWebPush(browser, message), "failed", "no key, nothing sent");
    assert.equal(seen.length, 0);

    process.env.WEB_PUSH_PRIVATE_KEY = pair.getPrivateKey().toString("base64url");
    assert.equal(webPushConfigured(), true);
    assert.equal(webPushPublicKey(), pair.getPublicKey().toString("base64url"));
    assert.equal(await sendWebPush(browser, message), "sent");
    const [{ url, init }] = seen;
    assert.equal(url, browser.endpoint);
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers["Content-Encoding"], "aes128gcm");
    assert.equal(init.headers.TTL, String(7 * 24 * 60 * 60));
    assert.equal(init.headers.Urgency, "high");
    assert.equal(init.headers.Topic, topicOf("inquiry-1"));
    assert.match(init.headers.Topic, /^[\w-]{1,32}$/);
    assert.match(init.headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    assert.deepEqual(JSON.parse(browserReads(Buffer.from(init.body), ua.getPrivateKey(), auth).toString()), message, "only that browser can read it");

    for (const [status, outcome] of [[200, "sent"], [202, "sent"], [404, "gone"], [410, "gone"], [400, "failed"], [403, "failed"], [413, "failed"], [429, "failed"], [500, "failed"]]) {
      answer = () => new Response(null, { status });
      assert.equal(await sendWebPush(browser, message), outcome, String(status));
    }
    answer = () => {
      throw new TypeError("fetch failed");
    };
    assert.equal(await sendWebPush(browser, message), "failed", "the network");
    const count = seen.length;
    assert.equal(await sendWebPush({ ...browser, endpoint: "https://evil.example/push" }, message), "gone", "never posted to");
    assert.equal(await sendWebPush({ ...browser, p256dh: Buffer.alloc(65, 9).toString("base64url") }, message), "gone", "keys no browser made");
    assert.equal(seen.length, count);
  } finally {
    globalThis.fetch = realFetch;
    process.env.WEB_PUSH_PRIVATE_KEY = kept ?? "";
  }
});
