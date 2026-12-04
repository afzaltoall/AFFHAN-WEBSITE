import "server-only";
import crypto from "node:crypto";

/**
 * Firebase Cloud Messaging's HTTP v1 API, which delivers the app's notifications (lib/inquiry-news.ts; the owner,
 * 2026-12-04). Free whatever the number sent. No SDK: the service account's key signs a short JWT, Google's token
 * endpoint exchanges it for an hour's access token (kept until five minutes before it ends), and each notification
 * is one POST.
 *
 * FCM_SERVICE_ACCOUNT holds the service account's JSON file as Firebase gives it (Project settings → Service accounts
 * → Generate new private key), pasted whole; base64 of it works too. Unset or unreadable, nothing is sent and nothing
 * fails (fcmConfigured). FCM_ENDPOINT is the release gate's fake FCM, never set on Vercel.
 *
 * Never logs a phone's token, the key or what a notification says.
 */

interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  keyId: string | null;
  tokenUri: string;
}

const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const FCM = "https://fcm.googleapis.com";
const WAIT_MS = 8_000;

/** The app's notification channel ("Your requests"), its small icon and its colour: android/app/src/main in the app. */
export const ANDROID_CHANNEL = "requests";
/** The product suggestions' own channel ("Products for you"), which a customer can turn off alone (MainActivity). */
export const ANDROID_PRODUCTS_CHANNEL = "products";
export const ANDROID_ICON = "ic_stat_affhan";
export const ANDROID_COLOR = "#176579";

/** Two weeks: a phone that is off longer gets the request's latest news when it is back, or nothing. */
const KEEP_FOR = "1209600s";

let read: { raw: string; account: ServiceAccount | null } | null = null;

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT?.trim() ?? "";
  if (read?.raw !== raw) read = { raw, account: raw ? accountOf(raw) : null };
  return read.account;
}

function accountOf(raw: string): ServiceAccount | null {
  try {
    const json = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = json ?? {};
    if (typeof projectId !== "string" || typeof clientEmail !== "string" || typeof privateKey !== "string") return null;
    if (!projectId || !clientEmail || !privateKey.includes("PRIVATE KEY")) return null;
    return {
      projectId,
      clientEmail,
      // A key pasted through a form can arrive with its line breaks written out as \n.
      privateKey: privateKey.replace(/\\n/g, "\n"),
      keyId: typeof json.private_key_id === "string" && json.private_key_id ? json.private_key_id : null,
      tokenUri: typeof json.token_uri === "string" && json.token_uri ? json.token_uri : GOOGLE_TOKEN_URI,
    };
  } catch {
    return null;
  }
}

/** Whether notifications can be sent at all: FCM_SERVICE_ACCOUNT is set and readable. */
export function fcmConfigured(): boolean {
  return serviceAccount() !== null;
}

let access: { token: string; until: number; account: string } | null = null;

async function accessToken(account: ServiceAccount, renew: boolean): Promise<string> {
  if (!renew && access && access.account === account.clientEmail && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", ...(account.keyId ? { kid: account.keyId } : {}) };
  const claims = { iss: account.clientEmail, scope: SCOPE, aud: account.tokenUri, iat: now, exp: now + 3600 };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(account.privateKey).toString("base64url");
  const res = await fetch(account.tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(WAIT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`FCM sign-in answered HTTP ${res.status}`);
  const body = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
  if (typeof body?.access_token !== "string" || !body.access_token) throw new Error("FCM sign-in gave no access token");
  const lasts = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 3600;
  access = { token: body.access_token, until: Date.now() + Math.max(60, lasts - 300) * 1000, account: account.clientEmail };
  return access.token;
}

const base64url = (text: string) => Buffer.from(text, "utf8").toString("base64url");

export interface PushMessage {
  title: string;
  body: string;
  /** Handed to the app with the notification, for what to open when it is tapped. Strings only, as FCM requires. */
  data: Record<string, string>;
  /**
   * One a request: a newer notification about the same request replaces the older one on the phone, and a phone that
   * was off is given only the latest.
   */
  tag: string;
  /** The Android channel: the requests' unless said (product suggestions have their own). */
  channel?: string;
  /** A picture shown with it (https), as a product suggestion carries its product's. */
  image?: string;
  /** HIGH for a request's news; NORMAL for a suggestion, which can wait for the phone's next wake. */
  priority?: "HIGH" | "NORMAL";
  /** How long FCM keeps it for a phone that is off: two weeks unless said. */
  ttl?: string;
}

/** sent; gone: the phone's token no longer works (the app uninstalled, or its data cleared), so forget it; failed. */
export type PushOutcome = "sent" | "gone" | "failed";

/** Send one notification to one phone. Never throws. */
export async function sendPush(token: string, message: PushMessage): Promise<PushOutcome> {
  const account = serviceAccount();
  if (!account) return "failed";
  const base = (process.env.FCM_ENDPOINT?.trim() || FCM).replace(/\/+$/, "");
  const url = `${base}/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`;
  const payload = JSON.stringify({
    message: {
      token,
      notification: { title: message.title, body: message.body, ...(message.image ? { image: message.image } : {}) },
      data: message.data,
      android: {
        priority: message.priority ?? "HIGH",
        collapse_key: message.tag,
        ttl: message.ttl ?? KEEP_FOR,
        notification: { channel_id: message.channel ?? ANDROID_CHANNEL, tag: message.tag, icon: ANDROID_ICON, color: ANDROID_COLOR },
      },
    },
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${await accessToken(account, attempt > 0)}`, "content-type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(WAIT_MS),
        cache: "no-store",
      });
    } catch {
      return "failed";
    }
    if (res.ok) return "sent";
    // An access token can end before its time (the key was rotated): once more, with a new one.
    if (res.status === 401 && attempt === 0) continue;
    return pushOutcomeOf(res.status, await res.json().catch(() => null));
  }
  return "failed";
}

/**
 * What an FCM error means for the phone's token. Only FCM's own word that the token is dead forgets it
 * (UNREGISTERED, or a token FCM cannot read): a wrong project or key (SENDER_ID_MISMATCH, 403, a 404 for the project)
 * fails every send alike, and must not empty the list of phones while someone fixes it.
 */
export function pushOutcomeOf(status: number, body: unknown): PushOutcome {
  const error = (body as { error?: { status?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  const details = Array.isArray(error?.details) ? error.details : [];
  const codes = details.map((d) => (d && typeof d === "object" ? (d as { errorCode?: unknown }).errorCode : null));
  if (codes.includes("UNREGISTERED")) return "gone";
  if (status === 400 && error?.status === "INVALID_ARGUMENT" && /registration token/i.test(String(error?.message ?? ""))) return "gone";
  return "failed";
}
