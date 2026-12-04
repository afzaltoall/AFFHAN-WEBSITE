import { NextResponse } from "next/server";
import { refuseUnlessCron } from "@/lib/cron-auth";
import { runProductNews } from "@/lib/server/product-news";
import { pushTablesMissing } from "@/lib/server/push-devices";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The day's product suggestions in the app's notifications (lib/server/product-news.ts; the owner, 2026-12-04):
 * every customer with a phone signed up, due one (two days since the last when matched to them, three when popular)
 * and with one to give, gets a product from the categories they opened, saved or asked about, or a popular one.
 *
 * WHO CALLS THIS. Vercel's cron, once a day at 13:30 UTC, 19:00 in India (vercel.json), with the bearer token it sends
 * itself. Two calls at once are safe: a suggestion is recorded before it is sent, and only by the run that finds none
 * within the gap.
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
