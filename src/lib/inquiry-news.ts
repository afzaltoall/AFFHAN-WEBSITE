import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { brevoConfigured } from "@/lib/brevo";
import { canSendEmail, sendEmail } from "@/lib/email";
import { inquiryUpdateEmail, inquiryUpdatesEmail } from "@/lib/email-templates";
import {
  INQUIRY_EMAIL_QUIET_MS,
  INQUIRY_NEWS_SETTLE_MS,
  emailAndBrowserFor,
  inquiryNewsOf,
  inquiryNewsWords,
  isNewsTo,
} from "@/lib/inquiry-news-rules";
import { upstash } from "@/lib/rate-limit";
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
 * Three ways:
 *   - the app, on every phone signed in to the account (lib/server/push-devices.ts, Firebase), for any request;
 *   - the browser, on every browser the customer signed up on the website (lib/server/web-push-subscriptions.ts);
 *   - an email to the account's address (lib/email-templates.ts), which reaches everyone, an iPhone or a browser that
 *     said no included. The phones and browsers hear each request on its own; the email waits until the team has left
 *     the customer's requests alone for INQUIRY_EMAIL_QUIET_MS and tells every update since in one email (the owner:
 *     ten requests marked Checked had sent ten emails). The updates wait in Upstash (inquiry-mail:<userId>), and the
 *     run of the customer's latest change takes them, in one step, and sends: inquiryUpdateEmail for one,
 *     inquiryUpdatesEmail for more. Where Upstash can't hold one, it goes alone at once, as it did before.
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
      const customers = new Set<string>();
      for (const id of ids) {
        try {
          const customer = await tellCustomer(id, since);
          if (customer) customers.add(customer);
        } catch (error) {
          if (pushTablesMissing(error)) return;
          console.error("inquiry news failed:", error instanceof Error ? error.name : "unknown");
        }
      }
      // The email: every customer here with updates waiting, once the team has left their requests alone for the
      // minute (emailWhenQuiet). Every run with a queue to see to waits, so a change that tells nothing itself (back
      // to New) still lets the earlier updates go.
      const waiting: string[] = [];
      for (const customer of customers) if (await hasQueue(customer)) waiting.push(customer);
      await Promise.all(
        waiting.map((customer) =>
          emailWhenQuiet(customer, since).catch((error) =>
            console.error("inquiry email failed:", error instanceof Error ? error.name : "unknown"),
          ),
        ),
      );
    });
  } catch {
    // Outside a request (a script, a test), where after() has nowhere to run: nothing is sent.
  }
}

/**
 * Tell the phones and browsers about one request, and put its email in the customer's queue (or send it alone, where
 * Upstash can't hold it). Returns the request's customer, whatever it told, so the run can see to their email.
 */
async function tellCustomer(inquiryId: string, since: number): Promise<string | null> {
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
  // Gone, or from nobody's account: nobody to tell.
  if (!now?.userId) return null;
  const customer = now.userId;
  // Set aside as spam or deleted: nothing to tell about it.
  if (now.status === "spam" || now.status === "deleted") return customer;
  // Changed again since this was scheduled: the later change's run sends, once it has stood.
  if (now.statusUpdatedAt && now.statusUpdatedAt.getTime() > since) return customer;

  const news = inquiryNewsOf(now);
  const told = inquiryNewsWords(now);
  if (!news || !told) return customer;
  const before = await lastTold(inquiryId);
  if (!isNewsTo(before, news)) return customer;

  // The app's phones for any request; the browser and the inbox for one sent from EMAIL_AND_BROWSER_FROM on.
  const widely = emailAndBrowserFor(now.createdAt) && now.user?.accountStatus === "ACTIVE";
  const tokens = fcmConfigured() ? await pushTokensOf(now.userId) : [];
  const browsers = widely && webPushConfigured() ? await browsersOrNone(now.userId) : [];
  const email = widely && now.user?.email && canSendEmail().ok ? now.user.email : null;
  if (!tokens.length && !browsers.length && !email) return customer;
  if (!(await claimTold(inquiryId, news.key))) return customer;

  // The email waits in the customer's queue for the minute's other updates (emailQueued sends them as one); alone, at
  // once, only where Upstash can't hold it.
  const queued = email ? await queueEmail(customer, inquiryId, news.key) : false;
  const tag = `inquiry-${inquiryId}`;
  const [phones, tabs, mailed] = await Promise.all([
    Promise.all(
      tokens.map((token) => sendPush(token, { title: news.title, body: news.body, data: { kind: "inquiry", inquiryId, userId: now.userId! }, tag })),
    ),
    Promise.all(browsers.map((browser) => sendWebPush(browser, { title: news.title, body: news.body, url: REQUESTS_PATH, tag }))),
    email && !queued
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
  // Waiting in the queue counts as on its way: the customer's email will carry it.
  if (!phonesSent && !browsersSent && !emailed && !queued) await giveBackTold(inquiryId, news.key, before);
  const emailWord = email
    ? queued
      ? "email queued"
      : emailed
        ? "emailed"
        : `not emailed (${mailed && !mailed.ok ? mailed.reason : "unknown"})`
    : "no email";
  const goneCount = goneTokens.length + goneBrowsers.length;
  console.info(
    `inquiry news: request ${inquiryId}, ${told.status}: ${phonesSent} of ${tokens.length} phone(s), ${browsersSent} of ${browsers.length} browser(s), ${emailWord}${goneCount ? `, ${goneCount} gone` : ""}`,
  );
  return customer;
}

/** A customer's updates waiting for their email: the request's id, and the news key it was told with. */
const mailQueue = (userId: string) => `inquiry-mail:${userId}`;
/** How long Upstash may take before it is treated as down, as the limits and the supplier's emails treat it. */
const WAIT_MS = 1_500;
/** A queue nobody took (a run cut short) is dropped after a day. */
const QUEUE_KEEP_S = 24 * 60 * 60;
const within = <T,>(work: Promise<T>): Promise<T | null> =>
  Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS))]).catch(() => null);

/** Put a request's update in its customer's queue: false where Upstash can't take it (the email then goes alone). */
async function queueEmail(userId: string, inquiryId: string, key: string): Promise<boolean> {
  if (!upstash) return false;
  // HSET answers how many fields are new: 0 when this request was already waiting (its newer news replaces it).
  const added = await within(upstash.hset(mailQueue(userId), { [inquiryId]: { key } }));
  if (added === null) return false;
  await within(upstash.expire(mailQueue(userId), QUEUE_KEEP_S));
  return true;
}

async function hasQueue(userId: string): Promise<boolean> {
  if (!upstash) return false;
  return (await within(upstash.exists(mailQueue(userId)))) === 1;
}

/**
 * Take the customer's whole queue in one step, so that two runs never email the same update: renamed away first
 * (RENAME is atomic, and an update queued after it starts a queue of its own), then read and dropped.
 */
async function takeQueue(userId: string): Promise<Map<string, string>> {
  const taken = new Map<string, string>();
  if (!upstash) return taken;
  const taking = `${mailQueue(userId)}:taking:${randomUUID()}`;
  // Answers an error, so null here, when there is no queue: nothing waits.
  if ((await within(upstash.rename(mailQueue(userId), taking))) !== "OK") return taken;
  const items = await within(upstash.hgetall<Record<string, { key?: unknown }>>(taking));
  await within(upstash.del(taking));
  for (const [inquiryId, item] of Object.entries(items ?? {})) {
    if (item && typeof item.key === "string") taken.set(inquiryId, item.key);
  }
  return taken;
}

/** How long after its change a run may still be waiting for the minute: inside its route's maxDuration (90 s), with room to send. */
const LAST_WAIT_MS = 80_000;

/**
 * Once the team has left a customer's requests alone for INQUIRY_EMAIL_QUIET_MS: one email with every update waiting,
 * each as My Inquiries now says it, in the order the customer sent them. Changed again meanwhile, the run waits for the
 * minute after that change too, while it has time (the later change's run waits as well: whichever takes the queue
 * first sends it, and the other finds it gone). Out of time, it leaves the queue to the later run. An update whose
 * request has changed again since (back to New, set aside, or told something newer, which its own run queued) is left
 * out.
 */
async function emailWhenQuiet(userId: string, since: number): Promise<void> {
  let quietFrom = since;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, quietFrom + INQUIRY_EMAIL_QUIET_MS - Date.now())));
    const latest = await prisma.inquiry.aggregate({ where: { userId }, _max: { statusUpdatedAt: true } });
    const last = latest._max.statusUpdatedAt?.getTime() ?? 0;
    if (last <= quietFrom) break;
    if (last + INQUIRY_EMAIL_QUIET_MS > since + LAST_WAIT_MS) return;
    quietFrom = last;
  }
  const queued = await takeQueue(userId);
  if (!queued.size) return;
  const rows = await prisma.inquiry.findMany({
    where: { id: { in: [...queued.keys()] }, userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      status: true,
      customerStatus: true,
      statusNote: true,
      productName: true,
      user: { select: { email: true, name: true, firstName: true, accountStatus: true } },
    },
  });
  const updates: { productName: string; status: string; words: string; label: string }[] = [];
  for (const row of rows) {
    if (row.status === "spam" || row.status === "deleted") continue;
    const news = inquiryNewsOf(row);
    const told = inquiryNewsWords(row);
    if (!news || !told || news.key !== queued.get(row.id)) continue;
    updates.push({ productName: row.productName, ...told });
  }
  const user = rows[0]?.user;
  const email = user?.accountStatus === "ACTIVE" ? user.email : null;
  if (!updates.length || !email || !canSendEmail().ok) return;
  const name = user?.firstName?.trim() || user?.name || "";
  const message = updates.length === 1 ? inquiryUpdateEmail({ name, ...updates[0] }) : inquiryUpdatesEmail({ name, updates });
  const mailed = await sendEmail({ to: email, ...message });
  console.info(
    `inquiry news: one email for ${updates.length} request(s): ${mailed.ok ? "emailed" : `not emailed (${mailed.reason})`}`,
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
