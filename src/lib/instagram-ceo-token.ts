import crypto from "crypto";

// ---------------------------------------------------------------------------
// The CEO's link to the Instagram task (the owner, 2026-12-30: "avaruku naa admin access thara mudiyadhu ... avaruku oru
// page mari vachu link send paniduven ... login la ila direct ta avaru check panipaaru"). The link carries one key,
// /admin/ceo/instagram/<key>/, and the key is all the page asks: no sign-in, no cookie. It opens a page that only
// reads (names, usernames, counts, checks), never an email, a password, or a press that changes anything.
//
// The key is DERIVED from AUTH_SECRET with a label of its own, so it is the same on every request (the console shows
// it to copy) and can never pass for an admin, staff, customer, supplier or vault token, nor any of them for it.
// The cryptography alone, with no path aliases, so tests load it as it is.
//
// To take the link back (it was forwarded too far), change LABEL: the old link opens nothing from then on, and the
// console shows the new one. Rotating AUTH_SECRET does the same.
// ---------------------------------------------------------------------------

const LABEL = "affhan instagram ceo view v1";

/** The key the CEO's link carries: 43 characters of base64url, 256 bits. */
export function instagramCeoKey(authSecret: string): string {
  return crypto.createHmac("sha256", authSecret).update(LABEL).digest("base64url");
}

/** Whether a link's key is the CEO's. No secret means no key opens it. Constant-time, so a guess learns nothing. */
export function isInstagramCeoKey(key: string | null | undefined, authSecret: string | null): boolean {
  if (!key || !authSecret || key.length > 128) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(instagramCeoKey(authSecret));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** The page's address under the site, with its trailing slash (trailingSlash: true). */
export const instagramCeoPath = (key: string) => `/admin/ceo/instagram/${key}/`;
