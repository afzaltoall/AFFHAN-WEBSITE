import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyConsoleTriage, customerKeysOf, heldAmong } from "@/lib/lead-pool";
import { heldByMessage } from "@/lib/handling";
import { checkHandledInquiries, reopenCheckedInquiries } from "@/lib/inquiry-checked";
import { ASSIGN_GONE } from "@/lib/lead-pool-rules";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
// Handled tells signed-in customers' phones Checked after the response, once it has stood 12 s, and their email a
// minute after the team's last change to them (lib/inquiry-news.ts).
export const maxDuration = 90;

async function requireAdmin() {
  const admin = await getCurrentUser();
  return admin && admin.role === "admin" ? admin : null;
}

// Bulk inquiry actions (also used for single-row actions — the client always
// sends an array). Soft-delete/restore/status are status flips (nothing lost);
// "purge" is the only operation that actually removes rows.
//   { ids: string[], action: "delete" | "restore" | "purge" | "status", status?: "new"|"handled"|"spam" }
// "assign" is gone (2026-10-22): staff take customers from the open pool, and
// it answers 410 with the reason (ASSIGN_GONE) for anything still sending it.
// Handled on a customer somebody holds answers 409 and changes nothing: the
// person holding them closes them, by recording Lead or No lead.
const TRIAGE = ["new", "handled", "spam"] as const;

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return new NextResponse("Unauthorized", { status: 401 });

  const body = await req.json().catch(() => ({}));
  const ids: unknown = body?.ids;
  const action: unknown = body?.action;

  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((x) => typeof x === "string")) {
    return NextResponse.json({ error: "ids must be a non-empty string array" }, { status: 400 });
  }
  if (action !== "delete" && action !== "restore" && action !== "purge" && action !== "status" && action !== "assign") {
    return NextResponse.json({ error: "action must be delete | restore | purge | status | assign" }, { status: 400 });
  }

  try {
    if (action === "assign") return NextResponse.json({ error: ASSIGN_GONE }, { status: 410 });

    // Whose requests these are, read before the change (a purge removes the rows): the pool then applies its rule to
    // them at once (lib/lead-pool.ts, reconsiderTriage). Nothing left to handle, out of the pool; something to handle
    // again, back in.
    const keys = await customerKeysOf("inquiry", ids as string[]);
    const by = admin.name || admin.email;

    if (action === "purge") {
      const { count } = await prisma.inquiry.deleteMany({ where: { id: { in: ids as string[] } } });
      await applyConsoleTriage(keys, by);
      return NextResponse.json({ ok: true, action, count });
    }
    let status: string;
    if (action === "status") {
      if (!(TRIAGE as readonly string[]).includes(body?.status)) {
        return NextResponse.json({ error: "status must be new | handled | spam" }, { status: 400 });
      }
      status = body.status;
      // A held customer is closed by the person holding them, with Lead or No lead (the owner, 2026-10-22). Spam and
      // delete still end the hold.
      if (status === "handled") {
        const held = await heldAmong(keys);
        if (held.length) return NextResponse.json({ error: heldByMessage(held.map((h) => h.holder ?? ""), held.length) }, { status: 409 });
      }
    } else {
      status = action === "delete" ? "deleted" : "new"; // restore -> new
    }
    const { count } = await prisma.inquiry.updateMany({
      where: { id: { in: ids as string[] } },
      data: { status },
    });
    // Handled: a signed-in customer is told Checked; New again (or restored): Received again (lib/inquiry-checked.ts).
    const checked = status === "handled" ? await checkHandledInquiries(ids as string[], { id: admin.id, name: by }) : [];
    const received = status === "new" ? await reopenCheckedInquiries(ids as string[], { id: admin.id, name: by }) : [];
    await applyConsoleTriage(keys, by);
    return NextResponse.json({ ok: true, action, status, count, checked, received });
  } catch {
    return NextResponse.json({ error: "Bulk action failed" }, { status: 500 });
  }
}
