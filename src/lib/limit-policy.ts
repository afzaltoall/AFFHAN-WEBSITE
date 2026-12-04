/**
 * Every rate limit on the site, and what each does when Upstash cannot answer
 * (the owner's policy, 2026-10-09). lib/rate-limit.ts enforces this table; it
 * is kept free of path aliases and other modules so the policy can be tested
 * on its own (tests/security/limit-policy.test.mjs).
 *
 * "When Upstash is down" covers both cases the same way: the variables are
 * missing, or Upstash did not answer in time.
 *
 * - closed: refused with 503 ("... is unavailable right now"). The console's
 *   and the staff sign-in, where a guess is worth the most, photo search,
 *   where every request is a paid model call, and a supplier's photo uploads,
 *   where each is a file in our bucket and an application goes without them.
 * - open: let through with a warning in the log. Customers' sign-in, password
 *   reset, the contact form, quote requests, trip applications and saving a
 *   contact number, where a refused request is a customer lost and something
 *   else still holds: the database lockout and per-address caps, Turnstile
 *   where there is one, and a session for anything that needs one.
 *
 * Under `next dev` everything is let through: working on the site needs no
 * Redis (lib/protections.ts).
 */

export type WhenDown = "open" | "closed";

export interface LimitSpec {
  /** What the limit is counted by: "account or IP" counts a signed-in visitor's account, anyone else's connection. */
  per: "IP" | "account" | "account or IP" | "IP and video";
  count: number;
  /** In @upstash/ratelimit's notation: "15 m", "1 h". */
  window: `${number} ${"s" | "m" | "h" | "d"}`;
  whenDown: WhenDown;
  /** The feature, in the words of a 503: "Sign-in is unavailable right now." */
  feature: string;
}

// The counts are for real users first (the owner, 2026-10-14: "generous limits for real users"). A connection is
// often many people, an office or a mobile network behind one address, so the per-connection limits are well
// above what one person does; what stops a guesser is what counts per account or per address (the database
// lockout, the per-address code caps), which no shared connection dilutes.
export const LIMITS = {
  /** /api/auth/login: a handful of people. The database lockout holds per account. */
  consoleLogin: { per: "IP", count: 10, window: "15 m", whenDown: "closed", feature: "Sign-in" },
  /** /api/employee/auth/login: the office shares one connection. */
  staffLogin: { per: "IP", count: 10, window: "15 m", whenDown: "closed", feature: "Sign-in" },
  /** /api/web/auth/login-password and /api/mobile/auth/login, one count for both. */
  customerLogin: { per: "IP", count: 20, window: "15 m", whenDown: "open", feature: "Sign-in" },
  /** The three steps of every reset, customer, staff and supplier: send, verify, set. Per address, lib/email-otp.ts. */
  passwordReset: { per: "IP", count: 10, window: "15 m", whenDown: "open", feature: "Password reset" },
  /** /api/contact. Per sender, the route's own cap in the database. */
  contact: { per: "IP", count: 10, window: "1 h", whenDown: "open", feature: "The contact form" },
  /** /api/inquiry (website) and /api/mobile/inquiries (app), one count per account. */
  inquiry: { per: "account", count: 30, window: "1 h", whenDown: "open", feature: "Quote requests" },
  /** /api/web/account/phone and /api/mobile/account/phone: saving the account's contact number (lib/contact-phone.ts). */
  contactPhone: { per: "account", count: 10, window: "1 h", whenDown: "open", feature: "Saving a number" },
  /** /api/mobile/push: the app signing a phone up for notifications, or off them (2026-12-04). It does so at every start
   *  and sign-in; open, since a refusal only delays a phone's notifications to its next start. */
  pushDevice: { per: "account", count: 60, window: "1 h", whenDown: "open", feature: "Notifications" },
  /** /api/mobile/account/profile: the app saving the account's name, company and address (lib/account-profile.ts). */
  profile: { per: "account", count: 30, window: "1 h", whenDown: "open", feature: "Saving your details" },
  /** /api/trip-applications (website and app). One application per account, email and number regardless. 30, not 10
   *  (2026-11-05, the owner: many could not apply): employees sign people up on one phone or one office Wi-Fi, and a
   *  carrier's shared address is many phones; the number rule, not this, keeps one application a person. */
  tripApplication: { per: "IP", count: 30, window: "1 h", whenDown: "open", feature: "Trip applications" },
  /** /api/search/image (website and app): each signed-in account, or each connection when signed out. */
  photoSearch: { per: "account or IP", count: 40, window: "1 h", whenDown: "closed", feature: "Photo search" },
  /** /api/search/image as well: a ceiling per connection, for many accounts behind one address. */
  photoSearchPerIp: { per: "IP", count: 200, window: "1 h", whenDown: "closed", feature: "Photo search" },
  /** /api/videos/[id]: counts a view once an hour; never refuses anything. */
  videoView: { per: "IP and video", count: 1, window: "1 h", whenDown: "open", feature: "Video views" },
  /** /api/supplier/auth/login, the supplier portal (2026-10-21). The database lockout holds per account. */
  supplierLogin: { per: "IP", count: 20, window: "15 m", whenDown: "open", feature: "Sign-in" },
  /** /api/supplier/auth/register: new supplier accounts, asking for the email code. Turnstile holds. */
  supplierRegister: { per: "IP", count: 10, window: "1 h", whenDown: "open", feature: "Registration" },
  /** /api/supplier/auth/register/verify: the code that opens the account (2026-10-23). The code's own attempt ceiling and the codes-per-address cap hold (lib/email-otp.ts). */
  supplierVerify: { per: "IP", count: 20, window: "15 m", whenDown: "open", feature: "Registration" },
  /** /api/supplier/offers and /api/supplier/me: applications sent or withdrawn and profile saves. A daily cap in the database holds (OFFERS_PER_DAY). */
  supplierApply: { per: "account", count: 100, window: "1 h", whenDown: "open", feature: "Applications" },
  /** /api/supplier/upload-url: each upload is a file in our bucket, and photos are optional, so a refusal costs an application nothing. */
  supplierUpload: { per: "account", count: 150, window: "1 h", whenDown: "closed", feature: "Photo upload" },
  /** /api/track: Live track & trace on /shipping/. Room for a customer checking their cargo all day; not for walking
   *  every number in turn. Fails open: a customer looking for their cargo is never turned away for Upstash's sake. */
  cargoTrack: { per: "IP", count: 60, window: "10 m", whenDown: "open", feature: "Cargo tracking" },
  /** /api/trip-applications/referral: whether an employee's link is live, asked once a visit through one. Open: a
   *  visitor is never kept from the trip for Upstash's sake. */
  tripReferralCheck: { per: "IP", count: 120, window: "10 m", whenDown: "open", feature: "The trip" },
  /** /api/trip-applications/document-url: the ID proof of an applicant who came through an employee's link (2026-11-02),
   *  up to three files an application, offered only to a live employee's link. Open: the proof is compulsory for those
   *  applicants, so a refusal would cost the application itself. 150, not 60 (2026-11-05): room for the thirty
   *  applications an hour one connection may now send, each with its sides and a retry. */
  tripDocumentUpload: { per: "IP", count: 150, window: "1 h", whenDown: "open", feature: "ID upload" },
  /** /api/admin/trip-documents/unlock: an admin's password, typed again to open applicants' ID proofs (2026-11-04).
   *  Closed, as the console's sign-in: a guess here is a guess at the admin's password. The database lockout holds per
   *  admin as well. */
  idProofUnlock: { per: "account", count: 10, window: "15 m", whenDown: "closed", feature: "Opening ID proofs" },
  /** /api/admin/instagram-task/vault/unlock: an admin's password, typed again to read the Instagram task's account
   *  passwords (2026-11-24). Closed, as the ID proofs' unlock: a guess here is a guess at the admin's password. */
  instagramVaultUnlock: { per: "account", count: 10, window: "15 m", whenDown: "closed", feature: "Opening Instagram passwords" },
} as const satisfies Record<string, LimitSpec>;

export type LimitName = keyof typeof LIMITS;

/** What a limit does when Upstash is missing or did not answer. */
export function whenUpstashDown(whenDown: WhenDown, production: boolean): "allow" | "refuse" {
  return production && whenDown === "closed" ? "refuse" : "allow";
}
