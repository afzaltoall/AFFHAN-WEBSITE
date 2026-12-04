/**
 * The website's notifications, in the customer's browser (the owner, 2026-12-04: "website panidu perfect taa"; the
 * server's side is lib/server/web-push.ts and /api/web/push/). The browser's own question is the only switch (the owner,
 * the same evening: "users ku on off kata venda ... just browser la katatum allow avalodha", "turn off la kudutha summa
 * summa off on panitu erupanga"): no page has a Turn on or a Turn off. A signed-in customer's press of Submit Inquiry
 * asks where this browser has never been asked, and signs it up again without a question where it allowed affhan.com
 * before. A customer who wants none blocks them in the browser, which drops its subscription; the server forgets the
 * browser at the next update, when the push service says it is gone.
 *
 * The service worker (public/sw.js) is registered only once a browser has allowed them, so pages load exactly as before
 * for everyone else. Where a browser can't have them (an iPhone's Safari outside the Home Screen, the Android app's
 * WebView, Brave while its Google push service is off), nothing is shown: the customer hears by email anyway.
 */

/** blocked: the customer said no in the browser; off: not signed up; on: signed up, this browser, this account. */
export type WebPushState = "blocked" | "off" | "on";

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

/** What the last press of Submit Inquiry started on this page (it may still be running), or null. */
let fromSubmit: Promise<WebPushState> | null = null;
/** The question is asked once a page: closed unanswered, it comes again on another page, never at every press. */
let askedOnThisPage = false;

/**
 * Call inside the press of Submit Inquiry, before anything is awaited, so a browser that asks shows its question. For a
 * signed-in customer the browser's permission decides: never asked here, the browser asks "Allow notifications?" now;
 * allowed before, the browser is signed up again without a question (a sign-up can be lost: a permission reset, a new
 * sign-in, a push service letting it go); blocked, nothing. A yes signs the browser up here, whatever is on screen by
 * then: the customer may close the confirmation, or go on to My Inquiries, before the browser has the answer.
 * The key must be known (webPushKey, read when the form opens): never a question whose yes could not be used.
 */
export function signUpOnSubmit(signedIn: boolean): void {
  fromSubmit = null;
  if (!signedIn || !knownKey || !webPushSupported()) return;
  const permission = Notification.permission;
  if (permission === "denied") return;
  if (permission === "default") {
    if (askedOnThisPage) return;
    askedOnThisPage = true;
  }
  const started = signUpBrowser(knownKey);
  started.catch(() => {});
  fromSubmit = started;
}

/** What the last press of Submit Inquiry started (it may still be running), or null when it started nothing. */
export function signUpFromSubmit(): Promise<WebPushState> | null {
  return fromSubmit;
}

/** The sign-up running now: a second call asks nothing more and waits for it. */
let signingUp: Promise<WebPushState> | null = null;

/**
 * Sign this browser up for the signed-in account. Its first step is the browser's question where one is needed, so it
 * is called straight from a press (Safari and Firefox ask only then); where the browser allowed before, that step
 * answers at once. Rejects when the browser or the website could not sign it up (Brave, with its Google push service
 * off, refuses the subscription).
 */
export function signUpBrowser(key: string): Promise<WebPushState> {
  signingUp ??= (async (): Promise<WebPushState> => {
    const permission = await Notification.requestPermission();
    if (permission === "denied") return "blocked";
    if (permission !== "granted") return "off";
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    // Already the website's, for this sign-in: nothing to write (the account's sign-ups are limited to 60 an hour,
    // with the app's).
    if (subscription && madeWith(subscription, key) && (await websiteHas(subscription.endpoint))) return "on";
    // Otherwise a fresh one, sure to work: one the website let go of may be dead at its push service (the push service
    // said it was gone), and one made with another key never works.
    if (subscription) await subscription.unsubscribe().catch(() => false);
    const fresh = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(key).buffer as ArrayBuffer,
    });
    const response = await fetch("/api/web/push/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: fresh.toJSON() }),
    });
    if (!response.ok) throw new Error(`the website answered ${response.status}`);
    return "on";
  })().finally(() => {
    signingUp = null;
  });
  return signingUp;
}

/**
 * Where this browser allowed affhan.com notifications, see that the signed-in account still has it, without a question
 * (the owner's phone, 2026-12-04: allowed, yet nothing signed up, because the yes came after the confirmation had gone,
 * which the version then live dropped). A sign-up is also lost to a new sign-in, or to a push service letting it go.
 * Resolves null where the browser has not allowed them, or nothing could be done.
 */
export async function keepSignedUp(): Promise<WebPushState | null> {
  if (!webPushSupported() || Notification.permission !== "granted") return null;
  const key = await webPushKey();
  if (!key) return null;
  return signUpBrowser(key).catch(() => null);
}

/** Whether the website sends the signed-in account's news to this subscription, through this sign-in. */
async function websiteHas(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch("/api/web/push/status/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    });
    return response.ok && ((await response.json()) as { on?: unknown }).on === true;
  } catch {
    return false;
  }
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
