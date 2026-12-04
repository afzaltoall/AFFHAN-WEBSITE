/**
 * The website's notifications, in the customer's browser (the owner, 2026-12-04: "website panidu perfect taa"; the
 * server's side is lib/server/web-push.ts and /api/web/push/). Nothing here runs until a page shows the offer
 * (components/notifications/WebPushOffer.tsx), and the service worker (public/sw.js) is registered only when the
 * customer presses Turn on, so pages load exactly as before for everyone else.
 *
 * Where a browser can't have them, they are "unsupported" and nothing is shown: an iPhone's Safari outside the Home
 * Screen, the Android app's WebView, a page that isn't on HTTPS. The customer still hears by email.
 */

/** unsupported: never offered here; blocked: the customer said no in the browser; off; on (this browser, this account). */
export type WebPushState = "unsupported" | "blocked" | "off" | "on";

export function webPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** This page's answer about the key, once known: a string, or null while the website has none. */
let knownKey: string | null | undefined;
let keyRead: Promise<string | null> | null = null;

/** The key browsers sign up with, or null while the website has none. Read once a page; a failed read is tried again. */
export function webPushKey(): Promise<string | null> {
  keyRead ??= (async () => {
    try {
      const response = await fetch("/api/web/push/", { cache: "no-store" });
      if (!response.ok) throw new Error(`the website answered ${response.status}`);
      const json = (await response.json()) as { publicKey?: unknown };
      knownKey = typeof json.publicKey === "string" && json.publicKey ? json.publicKey : null;
      return knownKey;
    } catch {
      keyRead = null;
      return null;
    }
  })();
  return keyRead;
}

/** The browser's answer to the question asked as Submit Inquiry was pressed (askOnSubmit), or null when none was. */
let askedOnSubmit: Promise<NotificationPermission> | null = null;

/**
 * Ask the browser "Allow notifications?" now, straight from the customer's press of Submit Inquiry (the owner, 2026-12-04:
 * "allow kekanum normal la browser la", and Turn on kept too). Called inside the press, before anything is awaited, so
 * every browser shows its question. Only where this browser has never been asked (a Block is the customer's, and
 * stays), and only once the website's key is known (webPushKey, read when the form opens): never a question whose yes
 * could not be used. The confirmation (WebPushOffer) takes the answer: a yes signs the browser up.
 */
export function askOnSubmit(): void {
  if (askedOnSubmit || !knownKey || !webPushSupported() || Notification.permission !== "default") return;
  try {
    const answer = Notification.requestPermission();
    if (answer && typeof answer.then === "function") askedOnSubmit = answer;
  } catch {
    askedOnSubmit = null;
  }
}

/** The answer to the question asked on Submit, or null when none was asked on this page. */
export function answerFromSubmit(): Promise<NotificationPermission> | null {
  return askedOnSubmit;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    return registration ? await registration.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

/**
 * Where this browser stands for the signed-in account. "on" only when the website itself says so: a browser can keep a
 * subscription the website has let go of (its sign-in ended, or another account signed it up since).
 */
export async function webPushState(key: string | null): Promise<WebPushState> {
  if (!webPushSupported() || !key) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const subscription = await currentSubscription();
  if (!subscription || !madeWith(subscription, key)) return "off";
  try {
    const response = await fetch("/api/web/push/status/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (!response.ok) return "off";
    return ((await response.json()) as { on?: unknown }).on === true ? "on" : "off";
  } catch {
    return "off";
  }
}

/**
 * Turn notifications on for this browser. Call it straight from the press, with the key already fetched: the browser's
 * question comes first, while the press is still fresh (Safari and Firefox ask only then). Throws when the website
 * could not sign the browser up.
 */
export async function turnOnWebPush(key: string): Promise<WebPushState> {
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  // Made with another key (the website's key changed): it can never be used, so start again.
  if (subscription && !madeWith(subscription, key)) {
    await subscription.unsubscribe().catch(() => false);
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key).buffer as ArrayBuffer });
  }
  const response = await fetch("/api/web/push/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  if (!response.ok) throw new Error(`the website answered ${response.status}`);
  return "on";
}

/** Turn them off for this browser: the website forgets it, and the browser lets go of its subscription. */
export async function turnOffWebPush(): Promise<WebPushState> {
  const subscription = await currentSubscription();
  if (subscription) {
    await fetch("/api/web/push/", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => null);
    await subscription.unsubscribe().catch(() => false);
  }
  return "off";
}

function keyBytes(key: string): Uint8Array {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "=");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Whether a subscription was made with this key (a browser that doesn't say is taken at its word). */
function madeWith(subscription: PushSubscription, key: string): boolean {
  const given = subscription.options?.applicationServerKey;
  if (!given) return true;
  const a = new Uint8Array(given);
  const b = keyBytes(key);
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
