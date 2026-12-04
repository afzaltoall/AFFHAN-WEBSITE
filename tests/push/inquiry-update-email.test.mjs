// The email a customer gets when the team updates a request they sent (2026-12-04, the owner: "Both"; the email reaches
// every customer, whatever their phone; src/lib/email-templates.ts, inquiryUpdateEmail). An order's update: what My
// Inquiries says, the product, their first name, the way back; nothing about them read back. Run: npm run test:push
import { test } from "node:test";
import assert from "node:assert/strict";
import { inquiryUpdateEmail } from "@/lib/email-templates";

const email = (status, words, label, extra = {}) =>
  inquiryUpdateEmail({ name: "Ahmed Khan", productName: "Wireless earbuds", status, words, label, ...extra });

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
