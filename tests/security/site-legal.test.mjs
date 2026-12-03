// The website's and the app's own Terms and Privacy Policy, one text for both (2026-12-03): the pages draw
// lib/site-legal.ts and the app reads the same through /api/mobile/legal/<doc>/. The owner, over the app's check: the
// policies opened the whole website round them, printed a third of their text, said Cloudflare guards a sign-in the app
// does not have, said nothing of what the app keeps on the phone, gave the Google listing's address, and showed the Free
// China Trip inside the app ("correct this everything").
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const { PRIVACY_POLICY, TERMS, SITE_LEGAL, forApp, LEGAL_ADDRESS, DELETE_ACCOUNT_PATH, itemText } = await import("../../src/lib/site-legal.ts");

/** A source file's code, its comments taken out (a comment may quote the old wording). */
const read = (p) =>
  fs
    .readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/** Every word a document shows on the website. */
const webWords = (doc) =>
  doc.sections
    .flatMap((s) => [s.title, s.description, ...s.content.map((b) => ("h" in b ? b.h : "list" in b ? b.list.map(itemText).join(" | ") : `${b.p}${b.link?.text ?? ""}${b.after ?? ""}`))])
    .join("\n");

/** Every word the app is given. */
const appWords = (doc) => JSON.stringify(forApp(doc));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const iso = (d) => {
  const [day, month, year] = d.split(" ");
  return `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
};

test("both documents: a date, every section whole, and the sitemap's date is the newest of them", () => {
  for (const doc of [PRIVACY_POLICY, TERMS]) {
    assert.match(doc.updated, /^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    const ids = doc.sections.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, `${doc.slug}: section ids are unique`);
    for (const s of doc.sections) {
      assert.ok(s.title && s.description && s.content.length, `${doc.slug}/${s.id}`);
    }
  }
  const newest = [PRIVACY_POLICY, TERMS].map((d) => iso(d.updated)).sort().at(-1);
  assert.match(read("src/app/sitemap.ts"), new RegExp(`legal: '${newest}'`));
  assert.deepEqual(Object.keys(SITE_LEGAL).sort(), ["privacy", "terms"]);
});

test("the app's copy: every section, and nothing of the Free China Business Trip", () => {
  for (const doc of [PRIVACY_POLICY, TERMS]) {
    const app = forApp(doc);
    assert.deepEqual(
      app.sections.map((s) => s.id),
      doc.sections.map((s) => s.id),
    );
    assert.doesNotMatch(appWords(doc), /Free China|free-china-trip|China Business Trip/i, doc.slug);
    assert.equal(app.url, `https://affhan.com${doc.path}`);
  }
  // The website still says it: the trip's own documents are linked from both pages.
  assert.match(webWords(PRIVACY_POLICY), /The Free China Business Trip has its own Privacy Policy/);
  assert.match(webWords(TERMS), /The Free China Business Trip has its own Terms & Conditions/);
});

test("the registered office as the company writes it, and Cloudflare only where it runs", () => {
  assert.match(LEGAL_ADDRESS, /No\. 69\/46, Appavoo Tower, West Madha Church Road, near Harbour Gate No\. 3, Royapuram, Chennai 600 013/);
  for (const doc of [PRIVACY_POLICY, TERMS]) {
    const words = webWords(doc);
    assert.doesNotMatch(words, /S Madha Church Street|Appavoo Tower West/, doc.slug);
    // The app's sign-in has no Cloudflare check: every mention says it is the website's.
    for (const line of words.split(/(?<=\.)\s/).filter((l) => /Cloudflare/.test(l))) {
      assert.match(line, /website's/, line);
    }
  }
  assert.match(webWords(PRIVACY_POLICY), /AFFHAN INTERNATIONAL PVT LTD, No\. 69\/46/);
  assert.match(webWords(TERMS), /AFFHAN INTERNATIONAL PVT LTD, No\. 69\/46/);
});

test("the Privacy Policy says what the app keeps on the phone", () => {
  const cookies = PRIVACY_POLICY.sections.find((s) => s.id === "cookies");
  const at = cookies.content.findIndex((b) => "h" in b && b.h === "Stored on your phone by the AFFHAN app");
  assert.ok(at > 0, "its own heading");
  const items = cookies.content[at + 1].list.map(itemText).join(" ");
  assert.match(items, /secure storage/);
  assert.match(items, /Switch account/);
  assert.match(items, /recent searches/);
  assert.match(items, /uninstalling the app removes everything it stored/);
});

test("deleting an account: the same steps in the policy, the terms, the page and the app's labels", () => {
  assert.equal(DELETE_ACCOUNT_PATH, "/delete-account/");
  const rights = webWords(PRIVACY_POLICY);
  assert.match(rights, /In the app, open My AFFHAN, then Settings, then Delete account/);
  assert.match(rights, /affhan\.com\/delete-account/);
  assert.match(rights, /no longer linked to an account/);
  assert.match(webWords(TERMS), /You can delete your account at any time/);
  const page = read("src/app/delete-account/page.tsx");
  assert.match(page, /Tap Settings/);
  assert.match(page, /Tap Delete account/);
  assert.match(page, /no longer linked to an account/);
  assert.match(read("src/components/account/DeleteAccountPanel.tsx"), /\/login\/\?redirect=\/delete-account\//);
  assert.match(read("src/app/account/page.tsx"), /href="\/delete-account\/"/);
  assert.match(read("src/components/mobile/MyAffhanMenu.tsx"), /href="\/delete-account\/" label="Delete account"/);
});

test("the pages: drawn on the server, every section shown without scripts and in print", () => {
  for (const p of ["src/app/privacy-policy/page.tsx", "src/app/terms-conditions/page.tsx", "src/components/legal/LegalDocumentPage.tsx", "src/app/delete-account/page.tsx"]) {
    const code = read(p);
    assert.doesNotMatch(code, /^"use client"/m, `${p} is a server component`);
    assert.doesNotMatch(code, /framer-motion|whileInView/, `${p}: nothing waits for a script to be seen`);
  }
  const css = read("src/components/legal/legal.css");
  assert.match(css, /@media print/);
  assert.match(css, /body:has\(> main\[data-legal-doc\]\) > :not\(main\)/);
  assert.match(css, /prefers-reduced-motion/);
  // The grey line under each section's title, at text contrast.
  assert.match(read("src/components/legal/LegalDocumentPage.tsx"), /text-xs md:text-sm text-slate-500 mt-0\.5/);
});

test("the app's route: both documents, built with the site", () => {
  const route = read("src/app/api/mobile/legal/[doc]/route.ts");
  assert.match(route, /export const dynamic = "force-static"/);
  assert.match(route, /export const dynamicParams = false/);
  assert.match(route, /forApp\(found\)/);
});
