import { NextResponse } from "next/server";
import { mobileSessionOf } from "@/lib/mobile-auth";
import { readEndpoint, webPushIsOn, webPushTableMissing } from "@/lib/server/web-push-subscriptions";

export const dynamic = "force-dynamic";

/**
 * Whether this browser is signed up for the signed-in account's notifications now. A press of Submit Inquiry asks before
 * it signs an allowed browser up again (lib/web-push-client.ts): a browser can still hold a subscription the website has
 * let go of (its sign-in ended, another account signed it up since, or its push service said it was gone), and that
 * one is replaced with a fresh one.
 *
 *   POST /api/web/push/status/   { endpoint }   (POST, so the address never sits in a URL or a log)
 *   200 { on: boolean }   401 not signed in on the website   400 not a push service's address
 *
 * Read only, and no limit: it answers about the signed-in account's own browser and nothing else.
 */
export async function POST(request: Request) {
  const session = await mobileSessionOf(request);
  if (!session || session.bearer) return NextResponse.json({ error: "Sign in to get notifications." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  const endpoint = readEndpoint(body?.endpoint);
  if (!endpoint) return NextResponse.json({ error: "This browser's notifications can't be used." }, { status: 400 });
  try {
    return NextResponse.json(
      { on: await webPushIsOn({ endpoint, userId: session.user.id, sessionId: session.sessionId }) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (webPushTableMissing(error)) return NextResponse.json({ on: false });
    console.error("web push status error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
