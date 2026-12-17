import { NextResponse } from "next/server";
import { refuseUnlessCron } from "@/lib/cron-auth";
import { runProductNews } from "@/lib/server/product-news";
import { pushTablesMissing } from "@/lib/server/push-devices";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Product suggestions in the app's notifications (lib/server/product-news.ts; the owner, 2026-12-04, and since
 * 2026-12-17 up to four a day): every customer with a phone signed up and due one gets the next of a mix of kinds:
 * similar to what they opened, saved or asked about; from the categories they care about; trending; and a category
 * they have not looked at yet.
 *
 * WHO CALLS THIS. Vercel's cron, at 04:30, 07:30, 11:30 and 14:30 UTC: 10:00, 13:00, 17:00 and 20:00 in India
 * (vercel.json), with the bearer token it sends itself. Two calls at once are safe: a suggestion is recorded before it
 * is sent, and only by the run that finds none within the gap and fewer than the day's four.
 *
 *   GET /api/cron/product-news/          (the trailing slash: the site redirects without it, and the cron does not follow)
 *   Authorization: Bearer $CRON_SECRET
 *   ?dryRun=1                            what would go (counts and product ids, never who), sending nothing
 *
 * Fails closed: no CRON_SECRET, nobody gets in. Without FCM_SERVICE_ACCOUNT it sends nothing.
 */
export async function GET(request: Request) {
  const refused = refuseUnlessCron(request);
  if (refused) return refused;
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  try {
    return NextResponse.json(await runProductNews({ dryRun }));
  } catch (error) {
    if (pushTablesMissing(error)) return NextResponse.json({ error: "Product suggestions aren't set up on this database yet." }, { status: 503 });
    console.error("product news failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Product suggestions failed." }, { status: 500 });
  }
}
