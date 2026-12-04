import "server-only";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { brevoConfigured } from "@/lib/brevo";
import { canSendEmail, sendEmail } from "@/lib/email";
import { inquiryUpdateEmail } from "@/lib/email-templates";
import { INQUIRY_NEWS_SETTLE_MS, emailAndBrowserFor, inquiryNewsOf, inquiryNewsWords, isNewsTo } from "@/lib/inquiry-news-rules";
import { fcmConfigured, sendPush } from "@/lib/server/fcm";
import { forgetPushTokens, pushTablesMissing, pushTokensOf } from "@/lib/server/push-devices";
import { sendWebPush, webPushConfigured, type BrowserSubscription } from "@/lib/server/web-push";
import { browsersOf, forgetEndpoints, webPushTableMissing } from "@/lib/server/web-push-subscriptions";

/** Where a browser's notification opens: the customer's requests. */
const REQUESTS_PATH = "/account/inquiries/";

/**
 * What a signed-in customer is told when one of their requests says something new (the owner, 2026-12-04: "we do the
 * notifications"; that evening "Both", and "elaru work aganum"): Checked, Confirmed, Closed with its reason, or the
 * team's own words, in the words My Inquiries shows (lib/inquiry-news-rules.ts).
 *
 * Three ways, all at once:
 *   - the app, on every phone signed in to the account (lib/server/push-devices.ts, Firebase), for any request;
 *   - the browser, on every browser the customer signed up on the website (lib/server/web-push-subscriptions.ts);
 *   - an email to the account's address (lib/email-templates.ts, inquiryUpdateEmail), which reaches everyone, an
 *     iPhone or a browser that said no included.
 * The browser and the email only for a request sent since EMAIL_AND_BROWSER_FROM: the owner's "only requests sent
 * from now on". A tap on either notification opens the request's page.
 *
 * Every change to what a customer reads schedules it: the console's popup (/api/admin/inquiry/[id]) and every Handled
 * that moves Received to Checked (checkHandledInquiries: the console's rows and bulk, a salesperson's Lead or No lead).
 * It goes once the change has stood INQUIRY_NEWS_SETTLE_MS, from after(), as the supplier's decision emails do: the
 * console answers at once, a run of presses is one message about where it ended, and a wrong press put right within
 * the settle time reaches nobody. A run whose change is no longer the latest leaves it to the later one.
 *
 * Measured against what the customer was last told (InquiryNotice), claimed before sending so two runs never send it
 * twice, and given back when nothing reached them, so the next change still carries it. Nothing is sent where nothing
 * is set up (FCM_SERVICE_ACCOUNT, WEB_PUSH_PRIVATE_KEY, Brevo), or where the tables are missing.
 *
 * Never logs a token, an address or what a message says: the request's id, its status and how many were reached.
 */
export function scheduleInquiryNews(inquiryIds: readonly string[]): void {
  const ids = [...new Set(inquiryIds)].filter((id) => typeof id === "string" && id.length > 0);
  if (!ids.length || !(fcmConfigured() || webPushConfigured() || brevoConfigured())) return;
  const since = Date.now();
  try {
    after(async () => {
      await new Promise((resolve) => setTimeout(resolve, INQUIRY_NEWS_SETTLE_MS));
      for (const id of ids) {
        try {
          await tellCustomer(id, since);
        } catch (error) {
          if (pushTablesMissing(error)) return;
          console.error("inquiry news failed:", error instanceof Error ? error.name : "unknown");
        }
      }
    });
  } catch {
    // Outside a request (a script, a test), where after() has nowhere to run: nothing is sent.
  }
}

async function tellCustomer(inquiryId: string, since: number): Promise<void> {
  const now = await prisma.inquiry.findUnique({
    where: { id: inquiryId },
    select: {
      userId: true,
      status: true,
      customerStatus: true,
      statusNote: true,
      statusUpdatedAt: true,
      productName: true,
      createdAt: true,
      user: { select: { email: true, name: true, firstName: true, accountStatus: true } },
    },
  });
  // Gone, from nobody's account, or set aside as spam or deleted: nobody to tell.
  if (!now?.userId || now.status === "spam" || now.status === "deleted") return;
  // Changed again since this was scheduled: the later change's run sends, once it has stood.
  if (now.statusUpdatedAt && now.statusUpdatedAt.getTime() > since) return;

  const news = inquiryNewsOf(now);
  const told = inquiryNewsWords(now);
  if (!news || !told) return;
  const before = await lastTold(inquiryId);
  if (!isNewsTo(before, news)) return;

  // The app's phones for any request; the browser and the inbox for one sent from EMAIL_AND_BROWSER_FROM on.
  const widely = emailAndBrowserFor(now.createdAt) && now.user?.accountStatus === "ACTIVE";
  const tokens = fcmConfigured() ? await pushTokensOf(now.userId) : [];
  const browsers = widely && webPushConfigured() ? await browsersOrNone(now.userId) : [];
  const email = widely && now.user?.email && canSendEmail().ok ? now.user.email : null;
  if (!tokens.length && !browsers.length && !email) return;
  if (!(await claimTold(inquiryId, news.key))) return;

  const tag = `inquiry-${inquiryId}`;
  const [phones, tabs, mailed] = await Promise.all([
    Promise.all(
      tokens.map((token) => sendPush(token, { title: news.title, body: news.body, data: { kind: "inquiry", inquiryId, userId: now.userId! }, tag })),
    ),
    Promise.all(browsers.map((browser) => sendWebPush(browser, { title: news.title, body: news.body, url: REQUESTS_PATH, tag }))),
    email
      ? sendEmail({
          to: email,
          ...inquiryUpdateEmail({
            name: now.user?.firstName?.trim() || now.user?.name || "",
            productName: now.productName,
            status: told.status,
            words: told.words,
            label: told.label,
          }),
        })
      : Promise.resolve(null),
  ]);

  const goneTokens = tokens.filter((_, i) => phones[i] === "gone");
  if (goneTokens.length) await forgetPushTokens(goneTokens);
  const goneBrowsers = browsers.filter((_, i) => tabs[i] === "gone").map((b) => b.endpoint);
  if (goneBrowsers.length) await forgetEndpoints(goneBrowsers);

  const phonesSent = phones.filter((o) => o === "sent").length;
  const browsersSent = tabs.filter((o) => o === "sent").length;
  const emailed = mailed?.ok === true;
  if (!phonesSent && !browsersSent && !emailed) await giveBackTold(inquiryId, news.key, before);
  const emailWord = email ? (emailed ? "emailed" : `not emailed (${mailed && !mailed.ok ? mailed.reason : "unknown"})`) : "no email";
  const goneCount = goneTokens.length + goneBrowsers.length;
  console.info(
    `inquiry news: request ${inquiryId}, ${told.status}: ${phonesSent} of ${tokens.length} phone(s), ${browsersSent} of ${browsers.length} browser(s), ${emailWord}${goneCount ? `, ${goneCount} gone` : ""}`,
  );
}

/** The account's browsers, or none where this database has no table for them yet. */
async function browsersOrNone(userId: string): Promise<BrowserSubscription[]> {
  try {
    return await browsersOf(userId);
  } catch (error) {
    if (webPushTableMissing(error)) return [];
    throw error;
  }
}

async function lastTold(inquiryId: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ toldKey: string }[]>`SELECT "toldKey" FROM "InquiryNotice" WHERE "inquiryId" = ${inquiryId}`;
  return rows[0]?.toldKey ?? null;
}

/** Record the news as told, unless it already is: true for the one run that records it. */
async function claimTold(inquiryId: string, key: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ inquiryId: string }[]>`
    INSERT INTO "InquiryNotice" ("inquiryId", "toldKey", "toldAt") VALUES (${inquiryId}, ${key}, now())
    ON CONFLICT ("inquiryId") DO UPDATE SET "toldKey" = EXCLUDED."toldKey", "toldAt" = now()
      WHERE "InquiryNotice"."toldKey" IS DISTINCT FROM EXCLUDED."toldKey"
    RETURNING "inquiryId"`;
  return rows.length > 0;
}

/** Nothing reached them: back to what they were last told, unless something newer was recorded meanwhile. */
async function giveBackTold(inquiryId: string, key: string, before: string | null): Promise<void> {
  if (before === null) {
    await prisma.$executeRaw`DELETE FROM "InquiryNotice" WHERE "inquiryId" = ${inquiryId} AND "toldKey" = ${key}`;
  } else {
    await prisma.$executeRaw`UPDATE "InquiryNotice" SET "toldKey" = ${before} WHERE "inquiryId" = ${inquiryId} AND "toldKey" = ${key}`;
  }
}
