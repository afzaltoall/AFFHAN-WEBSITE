// The email a customer gets when the team updates a request they sent (2026-12-04, the owner: "Both"; the email reaches
// every customer, whatever their phone; src/lib/email-templates.ts, inquiryUpdateEmail). An order's update: what My
// Inquiries says, the product, their first name, the way back; nothing about them read back. Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import { inquiryUpdateEmail, inquiryUpdatesEmail } from "@/lib/email-templates";

const email = (status, words, label, extra = {}) =>
  inquiryUpdateEmail({ name: "Ahmed Khan", productName: "Wireless earbuds", status, words, label, ...extra });

const CHECKED_WORDS = "Our team has checked your request and will call you.";
const CONFIRMED_WORDS = "Confirmed. Our team will be in touch about the next steps.";
const checked = (productName, words = CHECKED_WORDS) => ({ productName, status: "CHECKED", words, label: "Checked" });

test('several updates at once are one email (the owner: "orae email mothama"), all Checked said once above them', () => {
  const message = inquiryUpdatesEmail({ name: "Ahmed Khan", updates: [checked("Wireless earbuds"), checked("Steel water bottle"), checked("Phone case")] });
  assert.equal(message.subject, "We've checked your AFFHAN requests");
  assert.match(message.text, /We've checked your requests/);
  assert.match(message.text, /Hi Ahmed,/);
  assert.equal(message.text.match(/Our team has checked these requests and will call you\./g)?.length, 1, "said once");
  assert.doesNotMatch(message.text, /Our team has checked your request and will call you\./, "not once a box");
  for (const product of ["Wireless earbuds", "Steel water bottle", "Phone case"]) assert.match(message.text, new RegExp(`Product: ${product}\\nStatus: Checked`));
  assert.doesNotMatch(message.text, /Message:/);
  assert.match(message.text, /See your requests: https:\/\/affhan\.com\/account\/inquiries\//);
  assert.match(message.text, /AFFHAN Sourcing Team/);
  assert.match(message.text, /You received this email because you sent requests on affhan\.com\. Questions\? Reply to this email\./);
  assert.equal(message.html.match(/class="box"/g)?.length, 3, "a box for each request, as the single email's");

  const confirmed = inquiryUpdatesEmail({ name: "Ahmed", updates: [checked("A", CONFIRMED_WORDS), checked("B", CONFIRMED_WORDS)].map((u) => ({ ...u, status: "CONFIRMED", label: "Confirmed" })) });
  assert.equal(confirmed.subject, "Your AFFHAN requests are confirmed");
  assert.match(confirmed.text, /Our team will be in touch about the next steps\./);
});

test("mixed updates, or the team's own words: each box says what My Inquiries says for it", () => {
  const message = inquiryUpdatesEmail({
    name: "Ahmed Khan",
    updates: [
      checked("Wireless earbuds"),
      { productName: "Steel water bottle", status: "CLOSED", words: "This request is closed. We couldn't agree on the price.", label: "Closed" },
      { productName: "Phone case", status: "CUSTOM", words: "Your samples are on the way.", label: "Your samples are on the way." },
    ],
  });
  assert.equal(message.subject, "Updates on your AFFHAN requests");
  assert.match(message.text, /Here is where these requests stand now\./);
  assert.match(message.text, /Product: Wireless earbuds\nStatus: Checked\nMessage: Our team has checked your request and will call you\./);
  assert.match(message.text, /Product: Steel water bottle\nStatus: Closed\nMessage: This request is closed\. We couldn't agree on the price\./);
  assert.match(message.text, /Product: Phone case\nStatus: Update\nMessage: Your samples are on the way\./, "the badge never repeats the team's words");

  // All Checked, but one with the team's own note: no longer the same plain news, so every box says its words.
  const noted = inquiryUpdatesEmail({ name: "", updates: [checked("A"), checked("B", `${CHECKED_WORDS} We have two suppliers for it.`)] });
  assert.equal(noted.subject, "Updates on your AFFHAN requests");
  assert.match(noted.text, /Hi there,/);
  assert.match(noted.text, /Message: Our team has checked your request and will call you\. We have two suppliers for it\./);
});

test("the combined email escapes what was typed, and never reads the customer's details back", () => {
  const message = inquiryUpdatesEmail({
    name: "Ahmed",
    updates: [checked("<script>alert(1)</script> bag"), { productName: "Cup", status: "CUSTOM", words: "Price: <b>$5</b> & up", label: "x" }],
  });
  assert.doesNotMatch(message.html, /<script>alert/);
  assert.match(message.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; bag/);
  assert.match(message.html, /Price: &lt;b&gt;\$5&lt;\/b&gt; &amp; up/);
  assert.doesNotMatch(message.text, /@|\+91|phone|reference/i, "no email, number or reference number");
});

test("each step has its own subject and heading, and says what My Inquiries says", () => {
  const checked = email("CHECKED", "Our team has checked your request and will call you.", "Checked");
  assert.equal(checked.subject, "We've checked your AFFHAN request");
  assert.match(checked.text, /We've checked your request/);
  assert.match(checked.text, /Hi Ahmed,/);
  assert.match(checked.text, /Our team has checked your request and will call you\./);
  assert.match(checked.text, /Product: Wireless earbuds/);
  assert.match(checked.text, /Status: Checked/);
  assert.match(checked.text, /See your requests: https:\/\/affhan\.com\/account\/inquiries\//);
  assert.match(checked.text, /AFFHAN Sourcing Team/);

  assert.equal(email("CONFIRMED", "Confirmed. Our team will be in touch about the next steps.", "Confirmed").subject, "Your AFFHAN request is confirmed");
  const closed = email("CLOSED", "This request is closed. We couldn't agree on the price.", "Closed");
  assert.equal(closed.subject, "An update on your AFFHAN request");
  assert.match(closed.text, /Your request is closed/);
  assert.match(closed.text, /We couldn't agree on the price\./);

  const custom = email("CUSTOM", "Your samples are on the way.", "Your samples are on the way.");
  assert.equal(custom.subject, "An update on your AFFHAN request");
  assert.match(custom.text, /Status: Update/, "the team's words are the message; the badge would only repeat them");
});

test("the HTML escapes what was typed, and keeps the plain text's words", () => {
  const message = email("CUSTOM", "Price: <b>$5</b> & up", "x", { productName: "<script>alert(1)</script> bag" });
  assert.doesNotMatch(message.html, /<script>alert/);
  assert.match(message.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; bag/);
  assert.match(message.html, /Price: &lt;b&gt;\$5&lt;\/b&gt; &amp; up/);
  assert.match(message.text, /Price: <b>\$5<\/b> & up/);
});

test("a greeting without a name, a product without one, and never the customer's details read back", () => {
  const message = email("CHECKED", "Our team has checked your request and will call you.", "Checked", { name: "  ", productName: "" });
  assert.match(message.text, /Hi there,/);
  assert.match(message.text, /Product: Your request/);
  assert.doesNotMatch(message.text, /@|\+91|phone|reference/i, "no email, number or reference number");
  assert.match(message.text, /You received this email because you sent a request on affhan\.com\. Questions\? Reply to this email\./);
});
