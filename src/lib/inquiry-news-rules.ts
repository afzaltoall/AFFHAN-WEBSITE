import { describeStatus } from "./inquiry-status";

/**
 * When a signed-in customer's phone is told about one of their requests (the owner, 2026-12-04: "we do the
 * notifications"), kept apart from the sending (lib/inquiry-news.ts) so the rules can be tested as they are.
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
  const told = describeStatus(input.customerStatus, input.statusNote);
  if (told.status === "PENDING") return null;
  // A notification has no badge beside it, so a reason alone ("We couldn't agree on the price.") says it is closed.
  const words = (told.status === "CLOSED" && told.note ? `This request is closed. ${told.note}` : told.message).trim();
  if (!words) return null;
  return {
    key: `${told.status}\n${words}`,
    title: clip(input.productName.replace(/\s+/g, " ").trim() || "Your request", NEWS_TITLE_MAX),
    body: clip(words, NEWS_BODY_MAX),
  };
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
