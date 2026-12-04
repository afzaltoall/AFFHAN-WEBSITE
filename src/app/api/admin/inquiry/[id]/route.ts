import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { applyConsoleTriage, customerKeysOf, heldAmong } from "@/lib/lead-pool";
import { heldByMessage } from "@/lib/handling";
import { checkHandledInquiries, reopenCheckedInquiries } from "@/lib/inquiry-checked";
import { describeStatus, isMobileInquiryStatus } from "@/lib/inquiry-status";
import { scheduleInquiryNews } from "@/lib/inquiry-news";

export const dynamic = "force-dynamic";
// The customer's phones are told after the response, once the change has stood 12 s, and their email a minute after
// the team's last change to them (lib/inquiry-news.ts).
export const maxDuration = 90;

async function requireAdmin() {
  const admin = await getCurrentUser();
  return admin && admin.role === "admin" ? admin : null;
}

const ALLOWED_STATUS = ["new", "handled", "spam"] as const;
const NOTE_MAX = 500;

/**
 * Update one inquiry. Two independent things live behind this verb.
 *
 * `status` is internal triage — new | handled | spam — and is unchanged: the
 * admin console's filter chips and bulk actions are built on it.
 *
 * `customerStatus` is the lifecycle the customer is shown on their account
 * page. Moving it stamps statusUpdatedAt and appends to the trail, so "why does
 * this say In Progress, and who said so" stays answerable later.
 *
 * A request carrying customerStatus takes that path; anything else falls
 * through to triage, so every existing caller behaves exactly as before.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  // ---- Customer-facing lifecycle -----------------------------------------
  if (body?.customerStatus !== undefined) {
    if (!isMobileInquiryStatus(body.customerStatus)) {
      return NextResponse.json(
        { error: "customerStatus must be PENDING, CHECKED, CONFIRMED, CLOSED or CUSTOM." },
        { status: 400 }
      );
    }

    const note = typeof body?.statusNote === "string" ? body.statusNote.trim() : "";
    if (note.length > NOTE_MAX) {
      return NextResponse.json(
        { error: `Note must be ${NOTE_MAX} characters or fewer.` },
        { status: 400 }
      );
    }
    // CUSTOM exists to say something the fixed three cannot. Without the text
    // the customer is left staring at a badge that tells them nothing.
    if (body.customerStatus === "CUSTOM" && !note) {
      return NextResponse.json(
        { error: "A custom status needs the text to show the customer." },
        { status: 400 }
      );
    }

    const before = await prisma.inquiry.findUnique({
      where: { id },
      select: { customerStatus: true },
    });
    if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const updated = await prisma.inquiry.update({
      where: { id },
      data: {
        customerStatus: body.customerStatus,
        statusNote: note || null,
        statusUpdatedAt: new Date(),
        statusEvents: {
          create: {
            fromStatus: before.customerStatus,
            toStatus: body.customerStatus,
            note: note || null,
            changedById: admin.id,
            // Copied, not just referenced: the trail has to stay readable
            // after staff turnover, when the id resolves to nobody.
            changedByName: admin.name || admin.email,
          },
        },
      },
      select: { id: true, customerStatus: true, statusNote: true, statusUpdatedAt: true },
    });
    scheduleInquiryNews([updated.id]);

    return NextResponse.json({
      id: updated.id,
      customerStatus: updated.customerStatus,
      statusNote: updated.statusNote,
      statusUpdatedAt: updated.statusUpdatedAt,
      ...describeStatus(updated.customerStatus, updated.statusNote),
    });
  }

  // ---- Internal triage ---------------------------------------------------
  // The bulk route's rules (/api/admin/inquiry): Handled on a customer somebody
  // holds answers 409, since the holder closes them with Lead or No lead; and
  // the pool applies the triage to the customer afterwards.
  const status = (ALLOWED_STATUS as readonly string[]).includes(body?.status) ? body.status : "new";
  try {
    const keys = await customerKeysOf("inquiry", [id]);
    if (status === "handled") {
      const held = await heldAmong(keys);
      if (held.length) return NextResponse.json({ error: heldByMessage(held.map((h) => h.holder ?? ""), held.length) }, { status: 409 });
    }
    const updated = await prisma.inquiry.update({ where: { id }, data: { status } });
    // Handled: a signed-in customer is told Checked; New again: Received again (lib/inquiry-checked.ts).
    const checked = status === "handled" ? await checkHandledInquiries([id], { id: admin.id, name: admin.name || admin.email }) : [];
    const received = status === "new" ? await reopenCheckedInquiries([id], { id: admin.id, name: admin.name || admin.email }) : [];
    await applyConsoleTriage(keys, admin.name || admin.email);
    return NextResponse.json({ id: updated.id, status: updated.status, ...(checked.length ? { customerStatus: "CHECKED" } : received.length ? { customerStatus: "PENDING" } : {}) });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}

// Permanently remove an inquiry.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  try {
    const keys = await customerKeysOf("inquiry", [id]);
    await prisma.inquiry.delete({ where: { id } });
    await applyConsoleTriage(keys, admin.name || admin.email);
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
