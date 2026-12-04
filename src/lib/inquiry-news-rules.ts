import { describeStatus } from "./inquiry-status";

/**
 * When a signed-in customer is told about one of their requests (the owner, 2026-12-04: "we do the notifications"; that
 * evening, by email and in the browser too), kept apart from the sending (lib/inquiry-news.ts) so the rules can be
 * tested as they are.
 *
 * News is what the customer reads on the request (describeStatus, lib/inquiry-status.ts) once it says something they
 * have not been told: Checked, Confirmed, Closed with its reason, or the team's own words; a note added to one counts
 * too. Never Received (PENDING): that is either the moment they sent it, which the app has just shown them, or the
 * office setting a request back to New, which is the office's housekeeping.
 *
 * Measured against what the phones were last told (InquiryNotice.toldKey), so setting a status and setting it back
 * within the settle time sends nothing, and the same news never goes twice.
 */

/** How long a change has to stand before the phone is told: as the supplier's emails (lib/supplier-news-rules.ts). */
export const INQUIRY_NEWS_SETTLE_MS = 12_000;

/**
 * The email waits until the team has left the customer's requests alone this long, then tells every update since in
 * one email (the owner, 2026-12-04: ten requests marked Checked had sent ten emails; "orae email mothama", and "1
 * minute", and only the requests that changed). The phones and browsers are still told each request on its own, after
 * INQUIRY_NEWS_SETTLE_MS. Each change starts the minute again, so a run of presses is one email about where they ended.
 */
export const INQUIRY_EMAIL_QUIET_MS = 60_000;

/**
 * The email and the browser's notification go with the app's from this moment (the owner, the evening of 2026-12-04:
 * "Both" channels, and "Only requests sent from now on"): a request sent before it is never written about by email or
 * to a browser, and its customer is never asked. The app's notifications, live since that morning, tell every request.
 */
export const EMAIL_AND_BROWSER_FROM = Date.parse("2026-12-04T20:00:00+05:30");

/** Whether a request sent at `createdAt` is told by email and in the browser too. */
export function emailAndBrowserFor(createdAt: Date | string | number): boolean {
  const at = createdAt instanceof Date ? createdAt.getTime() : new Date(createdAt).getTime();
  return Number.isFinite(at) && at >= EMAIL_AND_BROWSER_FROM;
}

/** About two lines of a notification; longer is cut with an ellipsis. */
export const NEWS_TITLE_MAX = 65;
export const NEWS_BODY_MAX = 240;

/** What a request's notification says, and the key it is remembered by. */
export interface InquiryNews {
  /** The status and the words the customer reads with it: equal keys are the same news. */
  key: string;
  /** The product, as the customer's request names it. */
  title: string;
  /** What the request now says, as My Inquiries says it. */
  body: string;
}

/**
 * The notification a request's status makes, or null when there is nothing to tell (Received, or a custom status
 * with no words, which the console refuses but an old row could hold).
 */
export function inquiryNewsOf(input: { customerStatus: string; statusNote: string | null; productName: string }): InquiryNews | null {
  const told = inquiryNewsWords(input);
  if (!told) return null;
  return {
    key: `${told.status}\n${told.words}`,
    title: clip(input.productName.replace(/\s+/g, " ").trim() || "Your request", NEWS_TITLE_MAX),
    body: clip(told.words, NEWS_BODY_MAX),
  };
}

/**
 * What a request's news says, whole (a notification clips it; an email has room): its status, the badge My Inquiries
 * shows, and the words. Null where inquiryNewsOf has nothing to tell.
 */
export function inquiryNewsWords(input: { customerStatus: string; statusNote: string | null }): { status: string; label: string; words: string } | null {
  const told = describeStatus(input.customerStatus, input.statusNote);
  if (told.status === "PENDING") return null;
  // A notification has no badge beside it, so a reason alone ("We couldn't agree on the price.") says it is closed.
  const words = (told.status === "CLOSED" && told.note ? `This request is closed. ${told.note}` : told.message).trim();
  if (!words) return null;
  return { status: told.status, label: told.label, words };
}

/** Whether the news is new to a phone last told `lastToldKey` (null: told nothing yet). */
export function isNewsTo(lastToldKey: string | null, news: InquiryNews | null): news is InquiryNews {
  return news !== null && news.key !== lastToldKey;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
