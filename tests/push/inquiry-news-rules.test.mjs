// What a customer's phone is told about a request, and when it is news (2026-12-04, the owner: "we do the
// notifications"; src/lib/inquiry-news-rules.ts). Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMAIL_AND_BROWSER_FROM,
  INQUIRY_EMAIL_QUIET_MS,
  INQUIRY_NEWS_SETTLE_MS,
  NEWS_BODY_MAX,
  NEWS_TITLE_MAX,
  emailAndBrowserFor,
  inquiryNewsOf,
  inquiryNewsWords,
  isNewsTo,
} from "@/lib/inquiry-news-rules";

const at = (customerStatus, statusNote = null, productName = "Wireless earbuds") => inquiryNewsOf({ customerStatus, statusNote, productName });

test("Received is never news: the moment it was sent, or the office setting it back to New", () => {
  assert.equal(at("PENDING"), null);
  assert.equal(at("PENDING", "a note"), null);
  assert.equal(at("NOT_A_STATUS"), null, "an unknown status reads as Received, as describeStatus says");
});

test("each step says what My Inquiries says, under the product's name", () => {
  assert.deepEqual(at("CHECKED"), {
    key: "CHECKED\nOur team has checked your request and will call you.",
    title: "Wireless earbuds",
    body: "Our team has checked your request and will call you.",
  });
  assert.equal(at("CONFIRMED").body, "Confirmed. Our team will be in touch about the next steps.");
  assert.equal(at("CLOSED").body, "This request is closed.");
  // The old In Progress is told as Checked, the same news.
  assert.equal(at("IN_PROGRESS").key, at("CHECKED").key);
});

test("a reason says the request is closed, since a notification has no badge beside it", () => {
  assert.equal(at("CLOSED", "We couldn't agree on the price.").body, "This request is closed. We couldn't agree on the price.");
});

test("the team's own words are the whole message; a custom status with no words tells nothing", () => {
  assert.equal(at("CUSTOM", "Samples leave Guangzhou on Friday.").body, "Samples leave Guangzhou on Friday.");
  assert.equal(at("CUSTOM", "   "), null);
  assert.equal(at("CUSTOM", null), null);
});

test("a note added to a step is news of its own", () => {
  const plain = at("CHECKED");
  const noted = at("CHECKED", "Quote sent to your email.");
  assert.equal(noted.body, "Our team has checked your request and will call you. Quote sent to your email.");
  assert.notEqual(noted.key, plain.key);
  assert.equal(isNewsTo(plain.key, noted), true);
});

test("news only when it differs from what the phones were last told", () => {
  const checked = at("CHECKED");
  assert.equal(isNewsTo(null, checked), true, "told nothing yet");
  assert.equal(isNewsTo(checked.key, checked), false, "the same news never goes twice");
  assert.equal(isNewsTo(checked.key, at("CONFIRMED")), true);
  assert.equal(isNewsTo(checked.key, null), false, "back to Received tells nothing");
});

test("long names and notes are cut to fit a notification, with an ellipsis", () => {
  const long = at("CUSTOM", "word ".repeat(100), "A very long product name ".repeat(10));
  assert.ok(long.title.length <= NEWS_TITLE_MAX, `${long.title.length}`);
  assert.ok(long.body.length <= NEWS_BODY_MAX, `${long.body.length}`);
  assert.ok(long.title.endsWith("…") && long.body.endsWith("…"));
  assert.equal(at("CHECKED", null, "  Wireless \n earbuds  ").title, "Wireless earbuds", "spaces and line breaks in a name fold");
  assert.equal(at("CHECKED", null, "  ").title, "Your request", "a request with no product name");
});

test("a change stands as long as the supplier's decision emails wait", () => {
  assert.equal(INQUIRY_NEWS_SETTLE_MS, 12_000);
});

test('the email waits a minute after the team\'s last change to the customer\'s requests (the owner: "1 minute")', () => {
  assert.equal(INQUIRY_EMAIL_QUIET_MS, 60_000);
  assert.ok(INQUIRY_EMAIL_QUIET_MS > INQUIRY_NEWS_SETTLE_MS, "the phones are told first, each request on its own");
});

test('the email and the browser: only requests sent from the evening the owner chose ("Only requests sent from now on")', () => {
  assert.equal(EMAIL_AND_BROWSER_FROM, Date.parse("2026-12-04T20:00:00+05:30"));
  assert.equal(emailAndBrowserFor(new Date("2026-12-04T14:30:00Z")), true, "8 pm in India, to the second");
  assert.equal(emailAndBrowserFor(new Date("2026-12-04T14:29:59Z")), false);
  assert.equal(emailAndBrowserFor("2026-12-05T09:00:00+05:30"), true);
  assert.equal(emailAndBrowserFor(new Date("2026-11-20T10:00:00Z")), false, "a request sent before is never written about");
  assert.equal(emailAndBrowserFor("not a date"), false);
});

test("the email's words are whole, where a notification clips them", () => {
  const long = "x".repeat(NEWS_BODY_MAX + 50);
  assert.deepEqual(inquiryNewsWords({ customerStatus: "CHECKED", statusNote: null }), {
    status: "CHECKED",
    label: "Checked",
    words: "Our team has checked your request and will call you.",
  });
  assert.deepEqual(inquiryNewsWords({ customerStatus: "CLOSED", statusNote: "We couldn't agree on the price." }), {
    status: "CLOSED",
    label: "Closed",
    words: "This request is closed. We couldn't agree on the price.",
  });
  assert.equal(inquiryNewsWords({ customerStatus: "CUSTOM", statusNote: long }).words, long);
  assert.equal(inquiryNewsWords({ customerStatus: "PENDING", statusNote: null }), null);
  assert.equal(inquiryNewsWords({ customerStatus: "CUSTOM", statusNote: "  " }), null);
  // The notification is the same words, clipped, under the same key.
  const news = inquiryNewsOf({ customerStatus: "CUSTOM", statusNote: long, productName: "Bag" });
  assert.equal(news.key, `CUSTOM\n${long}`);
  assert.ok(news.body.length <= NEWS_BODY_MAX);
});
