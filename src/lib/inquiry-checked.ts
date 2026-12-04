import { prisma } from "@/lib/prisma";
import { scheduleInquiryNews } from "@/lib/inquiry-news";

/** The client, or a transaction's: what lib/lead-pool.ts and lib/cargo.ts pass around. */
type Db = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

/**
 * A request marked Handled is at least "Checked" for its customer (the owner, 2026-11-02: "25 pending ... but there is
 * covered", of the console's Signed-in customers strip, where 17 of the 26 Pending were already marked Handled).
 *
 * Inquiry.status (the office's triage) and Inquiry.customerStatus (what a signed-in customer reads on their account)
 * stay two columns (lib/inquiry-status.ts), but they must not contradict each other: a request the office has handled
 * can no longer tell its customer "Pending: Our team will contact you shortly." The office set Checked by hand after
 * Handled 205 times; the 17 were the ones where that second click was missed. So every way of marking an inquiry
 * Handled calls this: the console's row and bulk buttons (/api/admin/inquiry/), its single-inquiry PATCH, and a
 * salesperson's Lead or No lead (closeOpenRequests in lib/lead-pool.ts). It moves a Received one (PENDING) to Checked
 * ("Our team has checked your request and will call you"), the least a handled request can truthfully say, which is
 * why it may be done for many at once where Confirmed or Closed may not: those follow the call, one request at a time,
 * from the console's popup. Never anything after Checked; nothing moves back when a request is set to
 * New again; Spam changes nothing. Only signed-in customers' requests: nobody else has a page that shows the status,
 * and the trail is theirs alone. Each move goes on the request's trail (InquiryStatusEvent) with who made it, as the
 * console's own control writes it. `by.id` is an AdminUser's id, or an Employee's for Lead or No lead.
 *
 * Returns the ids it moved. Inside `tx` when given (closeOpenRequests's transaction), else in one of its own. The
 * customers' phones are told Checked once the move has stood (lib/inquiry-news.ts); a transaction that rolls back leaves
 * them Received, and that run then finds nothing to tell.
 */
export async function checkHandledInquiries(
  ids: string[],
  by: { id: string | null; name: string | null },
  tx?: Db,
): Promise<string[]> {
  if (!ids.length) return [];
  const run = async (db: Db) => {
    const candidates = await db.inquiry.findMany({
      where: { id: { in: ids }, status: "handled", customerStatus: "PENDING", userId: { not: null } },
      select: { id: true },
    });
    const now = new Date();
    const moved: string[] = [];
    for (const { id } of candidates) {
      // One at a time, each only while it still says Pending, so a status somebody set a moment ago is never overwritten
      // and the trail never records a move that did not happen.
      const { count } = await db.inquiry.updateMany({
        where: { id, status: "handled", customerStatus: "PENDING" },
        data: { customerStatus: "CHECKED", statusUpdatedAt: now },
      });
      if (count) moved.push(id);
    }
    if (moved.length) {
      await db.inquiryStatusEvent.createMany({
        data: moved.map((inquiryId) => ({ inquiryId, fromStatus: "PENDING", toStatus: "CHECKED", changedById: by.id, changedByName: by.name, createdAt: now })),
      });
    }
    return moved;
  };
  const moved = tx ? await run(tx) : await prisma.$transaction(run, { maxWait: 10_000, timeout: 20_000 });
  scheduleInquiryNews(moved);
  return moved;
}

/**
 * The way back (the owner, 2026-11-17: "I put it back to New in admin, but the mobile still shows Checked"): a request
 * the console sets to New again (its New button, or Restore from Recently Deleted) is Received again for its signed-in
 * customer, when Checked is all they were told (or the old In Progress, which they read as Checked). Never Confirmed,
 * Closed or a custom message: those follow the call, are set in the popup, and are changed there. Each move on the
 * trail with who made it, as checkHandledInquiries writes it. Returns the ids it moved.
 */
export async function reopenCheckedInquiries(
  ids: string[],
  by: { id: string | null; name: string | null },
): Promise<string[]> {
  if (!ids.length) return [];
  return prisma.$transaction(
    async (db) => {
      const candidates = await db.inquiry.findMany({
        where: { id: { in: ids }, status: "new", customerStatus: { in: ["CHECKED", "IN_PROGRESS"] }, userId: { not: null } },
        select: { id: true, customerStatus: true },
      });
      const now = new Date();
      const moved: { id: string; from: string }[] = [];
      for (const { id, customerStatus } of candidates) {
        // Only while it still says what it said a moment ago and the request is still New, so a status somebody set
        // meanwhile is never overwritten.
        const { count } = await db.inquiry.updateMany({
          where: { id, status: "new", customerStatus },
          data: { customerStatus: "PENDING", statusUpdatedAt: now },
        });
        if (count) moved.push({ id, from: customerStatus });
      }
      if (moved.length) {
        await db.inquiryStatusEvent.createMany({
          data: moved.map((m) => ({ inquiryId: m.id, fromStatus: m.from, toStatus: "PENDING", note: "Set to New again", changedById: by.id, changedByName: by.name, createdAt: now })),
        });
      }
      return moved.map((m) => m.id);
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}
