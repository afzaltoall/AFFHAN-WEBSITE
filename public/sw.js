// AFFHAN's notifications in the browser (the owner, 2026-12-04). The website's server sends them when our team
// updates a customer's request (src/lib/inquiry-news.ts, src/lib/server/web-push.ts); this shows them, and opens the
// customer's requests when one is pressed.
//
// Nothing else. There is no fetch handler, so it never touches how a page loads, and it is registered only when a
// customer presses Turn on (src/lib/web-push-client.ts): every other visitor never has it.

const REQUESTS = "/account/inquiries/";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  const title = typeof message.title === "string" && message.title ? message.title : "AFFHAN";
  const tag = typeof message.tag === "string" && message.tag ? message.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof message.body === "string" ? message.body : "",
      icon: "/apple-icon.png",
      badge: "/notifications/badge-96.png",
      tag,
      renotify: Boolean(tag),
      data: { url: onThisSite(message.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(onThisSite(event.notification.data && event.notification.data.url), self.location.origin);
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const tab of tabs) {
        if (new URL(tab.url).pathname === url.pathname && "focus" in tab) {
          if ("navigate" in tab) await tab.navigate(url.href).catch(() => {});
          return tab.focus();
        }
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});

/** A path on this site, never anywhere else: whatever a message says, a press stays on affhan.com. */
function onThisSite(value) {
  try {
    const url = new URL(typeof value === "string" && value ? value : REQUESTS, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search : REQUESTS;
  } catch {
    return REQUESTS;
  }
}
