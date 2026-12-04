import "server-only";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { INQUIRY_NEWS_SETTLE_MS, inquiryNewsOf, isNewsTo } from "@/lib/inquiry-news-rules";
import { fcmConfigured, sendPush } from "@/lib/server/fcm";
import { forgetPushTokens, pushTablesMissing, pushTokensOf } from "@/lib/server/push-devices";

/**
 * The app's notification when one of a signed-in customer's requests says something new (the owner, 2026-12-04: "we
 * do the notifications"): Checked, Confirmed, Closed with its reason, or the team's own words, in the words My
 * Inquiries shows (lib/inquiry-news-rules.ts), on every phone signed in to the account (lib/server/push-devices.ts).
 * A tap opens the request.
 *
 * Every change to what a customer reads schedules it: the console's popup (/api/admin/inquiry/[id]) and every Handled
 * that moves Received to Checked (checkHandledInquiries: the console's rows and bulk, a salesperson's Lead or No lead).
 * It goes once the change has stood INQUIRY_NEWS_SETTLE_MS, from after(), as the supplier's decision emails do: the
 * console answers at once, a run of presses is one notification about where it ended, and a wrong press put right
 * within the settle time reaches nobody. A run whose change is no longer the latest leaves it to the later one.
 *
 * Measured against what the phones were last told (InquiryNotice), claimed before sending so two runs never send it
 * twice, and given back when no phone could be reached, so the next change still carries it. Nothing is sent before
 * FCM_SERVICE_ACCOUNT is set, or where the tables are missing.
 *
 * Never logs a token, an address or what a notification says: the request's id, its status and how many phones.
 */
export function scheduleInquiryNews(inquiryIds: readonly string[]): void {
  const ids = [...new Set(inquiryIds)].filter((id) => typeof id === "string" && id.length > 0);
  if (!ids.length || !fcmConfigured()) return;
  const since = Date.now();
  try {
    after(async () => {
      await new Promise((resolve) => setTimeout(resolve, INQUIRY_NEWS_SETTLE_MS));
      for (const id of ids) {
        try {
          await tellPhones(id, since);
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

async function tellPhones(inquiryId: string, since: number): Promise<void> {
  const now = await prisma.inquiry.findUnique({
    where: { id: inquiryId },
    select: { userId: true, status: true, customerStatus: true, statusNote: true, statusUpdatedAt: true, productName: true },
  });
  // Gone, from nobody's account, or set aside as spam or deleted: nobody to tell.
  if (!now?.userId || now.status === "spam" || now.status === "deleted") return;
  // Changed again since this was scheduled: the later change's run sends, once it has stood.
  if (now.statusUpdatedAt && now.statusUpdatedAt.getTime() > since) return;

  const news = inquiryNewsOf(now);
  if (!news) return;
  const before = await lastTold(inquiryId);
  if (!isNewsTo(before, news)) return;
  const tokens = await pushTokensOf(now.userId);
  if (!tokens.length) return;
  if (!(await claimTold(inquiryId, news.key))) return;

  const outcomes = await Promise.all(
    tokens.map((token) =>
      sendPush(token, {
        title: news.title,
        body: news.body,
        data: { kind: "inquiry", inquiryId, userId: now.userId! },
        tag: `inquiry-${inquiryId}`,
      }),
    ),
  );
  const gone = tokens.filter((_, i) => outcomes[i] === "gone");
  if (gone.length) await forgetPushTokens(gone);
  const sent = outcomes.filter((o) => o === "sent").length;
  if (!sent) await giveBackTold(inquiryId, news.key, before);
  const status = news.key.slice(0, news.key.indexOf("\n"));
  console.info(`inquiry news: request ${inquiryId}, ${status}: sent to ${sent} of ${tokens.length} phone(s)${gone.length ? `, ${gone.length} gone` : ""}`);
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

/** No phone could be reached: back to what they were last told, unless something newer was recorded meanwhile. */
async function giveBackTold(inquiryId: string, key: string, before: string | null): Promise<void> {
  if (before === null) {
    await prisma.$executeRaw`DELETE FROM "InquiryNotice" WHERE "inquiryId" = ${inquiryId} AND "toldKey" = ${key}`;
  } else {
    await prisma.$executeRaw`UPDATE "InquiryNotice" SET "toldKey" = ${before} WHERE "inquiryId" = ${inquiryId} AND "toldKey" = ${key}`;
  }
}
