import "server-only";
import crypto from "node:crypto";

/**
 * The website's notifications (the owner, 2026-12-04: "website panidu perfect taa", "elaru work aganum"): a customer's
 * browser told when the team updates a request they sent, as the app's phones are (lib/inquiry-news.ts). Sent with the
 * standard Web Push protocol and no SDK, as lib/server/fcm.ts sends the app's: the push service of the customer's own
 * browser carries it (RFC 8030), the message is encrypted so that only that browser can read it (RFC 8291), and the
 * push service knows it is ours by a signature (RFC 8292, VAPID). Chrome's goes through Google, Edge's through
 * Microsoft, Firefox's through Mozilla, Safari's through Apple: whatever the browser chose when it signed up.
 *
 * WEB_PUSH_PRIVATE_KEY on Vercel (a Secret) is the VAPID key: a P-256 private key, its 32 bytes in base64url (43
 * characters). Browsers sign up with its public half, which is worked out from it here and handed out by
 * GET /api/web/push/, so the two can never disagree. Unset or unreadable, nothing is offered and nothing is sent.
 * A subscription belongs to the key it was made with: a new key strands every browser signed up so far.
 *
 * Never logs a key, an address or what a notification says.
 */

/** Who the push services may write to about our messages: the address the website publishes. */
const SUBJECT = "mailto:info@affhan.com";
/** How long a push service keeps a message for a browser that is offline: a week. */
const DEFAULT_TTL_S = 7 * 24 * 60 * 60;
/** One record holds the whole message (RFC 8188's record size; a push service takes at most 4096 bytes anyway). */
const RECORD_SIZE = 4096;
const SEND_TIMEOUT_MS = 10_000;

/**
 * The push services a browser's subscription may point at, and nothing else: the server posts to the address a
 * browser gives it, so without this list a signed-in customer could make it post wherever they liked.
 */
const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
const PUSH_HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"];

export function pushEndpointAllowed(value: string): boolean {
  if (typeof value !== "string" || value.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export const base64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");

interface Vapid {
  /** The public key as browsers are given it: 65 bytes, uncompressed, in base64url. */
  publicKey: string;
  signer: crypto.KeyObject;
}

let read: { raw: string; vapid: Vapid | null } | null = null;

function vapid(): Vapid | null {
  const raw = process.env.WEB_PUSH_PRIVATE_KEY?.trim() ?? "";
  if (read?.raw !== raw) read = { raw, vapid: raw ? vapidOf(raw) : null };
  return read.vapid;
}

/** The key pair from the private key alone: its public half is the point it makes on P-256. */
export function vapidOf(privateKey: string): Vapid | null {
  try {
    const d = Buffer.from(privateKey, "base64url");
    if (d.length !== 32 || base64url(d) !== privateKey.replace(/=+$/, "")) return null;
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(d);
    const point = ecdh.getPublicKey();
    const signer = crypto.createPrivateKey({
      key: { kty: "EC", crv: "P-256", d: base64url(d), x: base64url(point.subarray(1, 33)), y: base64url(point.subarray(33, 65)) },
      format: "jwk",
    });
    return { publicKey: base64url(point), signer };
  } catch {
    return null;
  }
}

/** Whether browsers can be signed up and told anything: WEB_PUSH_PRIVATE_KEY is set and readable. */
export function webPushConfigured(): boolean {
  return vapid() !== null;
}

/** The public half browsers sign up with, or null while there is no key. */
export function webPushPublicKey(): string | null {
  return vapid()?.publicKey ?? null;
}

/**
 * The Authorization header for one push service (RFC 8292): a JWT naming that service (aud), lasting twelve hours (a
 * day at most is allowed), signed ES256 with the VAPID key, and the public key to check it with.
 */
export function vapidAuthorization(endpoint: string, key: Vapid, nowS = Math.floor(Date.now() / 1000)): string {
  const header = base64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64url(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowS + 12 * 60 * 60, sub: SUBJECT })));
  const unsigned = `${header}.${claims}`;
  const signature = crypto.sign("sha256", Buffer.from(unsigned), { key: key.signer, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${base64url(signature)}, k=${key.publicKey}`;
}

function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, length));
}

/**
 * The message encrypted for one browser (RFC 8291, "aes128gcm" of RFC 8188): a one-off key pair of ours meets the
 * browser's (p256dh), mixed with the browser's secret (auth), gives the key and nonce; one record, its last byte the
 * 0x02 that ends a message; in front of it the salt, the record size and our one-off public key. `given` fixes the
 * random parts, for the RFC's own example in the tests.
 */
export function encryptForBrowser(
  plaintext: Uint8Array,
  browser: { p256dh: Uint8Array; auth: Uint8Array },
  given?: { salt?: Uint8Array; serverPrivateKey?: Uint8Array },
): Buffer {
  if (browser.p256dh.length !== 65 || browser.p256dh[0] !== 0x04 || browser.auth.length !== 16) throw new Error("not a browser's keys");
  const server = crypto.createECDH("prime256v1");
  if (given?.serverPrivateKey) server.setPrivateKey(Buffer.from(given.serverPrivateKey));
  else server.generateKeys();
  const serverPublic = server.getPublicKey();
  const salt = Buffer.from(given?.salt ?? crypto.randomBytes(16));
  const shared = server.computeSecret(Buffer.from(browser.p256dh));
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), Buffer.from(browser.p256dh), serverPublic]);
  const ikm = hkdf(browser.auth, shared, keyInfo, 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0", "latin1"), 12);
  if (plaintext.length + 1 + 16 > RECORD_SIZE) throw new Error("message too long");
  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const record = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(plaintext), Buffer.from([0x02])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(serverPublic.length, 20);
  return Buffer.concat([header, serverPublic, record]);
}

/** What the service worker (public/sw.js) shows. `url` is a path on this site; `tag` replaces an older one. */
export interface WebPushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** A browser's subscription, as it was signed up (lib/server/web-push-subscriptions.ts). */
export interface BrowserSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Sent; gone (the push service no longer knows that browser, so forget it); or failed this time. */
export type WebPushOutcome = "sent" | "gone" | "failed";

/** The Topic header (RFC 8030): a newer message with the same topic replaces one still waiting. 32 characters at most. */
export function topicOf(tag: string): string {
  return crypto.createHash("sha256").update(tag).digest("base64url").slice(0, 32);
}

/** One message to one browser. Never throws. */
export async function sendWebPush(subscription: BrowserSubscription, message: WebPushMessage, ttlSeconds = DEFAULT_TTL_S): Promise<WebPushOutcome> {
  const key = vapid();
  if (!key) return "failed";
  if (!pushEndpointAllowed(subscription.endpoint)) return "gone";
  let body: Buffer;
  try {
    body = encryptForBrowser(Buffer.from(JSON.stringify(message)), {
      p256dh: Buffer.from(subscription.p256dh, "base64url"),
      auth: Buffer.from(subscription.auth, "base64url"),
    });
  } catch {
    // Keys no browser could have made: nothing will ever reach it.
    return "gone";
  }
  try {
    const response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(subscription.endpoint, key),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttlSeconds),
        Urgency: "high",
        Topic: topicOf(message.tag),
      },
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (response.status >= 200 && response.status < 300) return "sent";
    // 404 and 410: the browser unsubscribed, or the subscription expired.
    if (response.status === 404 || response.status === 410) return "gone";
    return "failed";
  } catch {
    return "failed";
  }
}
