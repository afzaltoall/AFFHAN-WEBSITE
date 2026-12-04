import { NextResponse } from "next/server";
import { mobileSessionOf } from "@/lib/mobile-auth";
import { checkPushDeviceRateLimit, limitReached } from "@/lib/rate-limit";
import { webPushConfigured, webPushPublicKey } from "@/lib/server/web-push";
import { forgetWebPush, readEndpoint, readSubscription, registerWebPush, webPushTableMissing } from "@/lib/server/web-push-subscriptions";

export const dynamic = "force-dynamic";

/**
 * The website's notifications (the owner, 2026-12-04; lib/server/web-push.ts sends them, lib/inquiry-news.ts decides
 * when): a signed-in customer's browser signs up for them, or off them.
 *
 *   GET    /api/web/push/   { publicKey }   the key browsers sign up with; null while the website has none
 *   POST   /api/web/push/   { subscription: PushSubscription.toJSON() }   sign this browser up
 *   DELETE /api/web/push/   { endpoint }                                   sign it off (Turn off)
 *
 *   200 { on: true | false }
 *   400 { error }   not a subscription from a push service we send to
 *   401 { error }   not signed in on the website (the app's Bearer has /api/mobile/push/)
 *   403 { error }   not from this site's own pages
 *   429 { error, reason: "rate_limited", retryAfterSeconds }   60 an hour per account, with the app's
 *   503 { error }   the website has no key, or this database has no table, yet
 *
 * Signing out needs nothing: the sign-in ending takes its browser with it (WebPushSubscription, ON DELETE CASCADE). The
 * session decides the account; the body never names one.
 */
export async function GET() {
  return NextResponse.json({ publicKey: webPushPublicKey() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const read = await readRequest(request);
  if ("refused" in read) return read.refused;
  if (!webPushConfigured()) return NextResponse.json({ error: "Notifications aren't available yet." }, { status: 503 });
  const subscription = readSubscription(read.body?.subscription);
  if (!subscription) return NextResponse.json({ error: "This browser's notifications can't be used." }, { status: 400 });
  try {
    await registerWebPush({ ...subscription, sessionId: read.sessionId, userId: read.userId });
    return NextResponse.json({ on: true });
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: Request) {
  const read = await readRequest(request);
  if ("refused" in read) return read.refused;
  const endpoint = readEndpoint(read.body?.endpoint);
  if (!endpoint) return NextResponse.json({ error: "This browser's notifications can't be used." }, { status: 400 });
  try {
    await forgetWebPush({ endpoint, userId: read.userId });
    return NextResponse.json({ on: false });
  } catch (error) {
    return failed(error);
  }
}

type Read = { refused: NextResponse } | { userId: string; sessionId: string; body: { subscription?: unknown; endpoint?: unknown } | null };

async function readRequest(request: Request): Promise<Read> {
  // A cookie goes with any request to this site, so a page elsewhere must not be able to sign a browser up.
  if (!fromThisSite(request)) return { refused: NextResponse.json({ error: "Not allowed." }, { status: 403 }) };
  const session = await mobileSessionOf(request);
  // The website's own sign-in only; the app signs its phones up through /api/mobile/push/.
  if (!session || session.bearer) {
    return { refused: NextResponse.json({ error: "Sign in to get notifications." }, { status: 401 }) };
  }
  const limit = await checkPushDeviceRateLimit(session.user.id);
  if (!limit.success) return { refused: limitReached("This account has changed its notifications many times in the last hour.", limit) };
  const body = await request.json().catch(() => null);
  return { userId: session.user.id, sessionId: session.sessionId, body: body && typeof body === "object" ? body : null };
}

/** The browser says the request came from this site's own pages (as /api/account/delete/ asks). */
function fromThisSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function failed(error: unknown) {
  if (webPushTableMissing(error)) {
    return NextResponse.json({ error: "Notifications aren't available yet." }, { status: 503 });
  }
  console.error("web push error:", error instanceof Error ? error.name : "unknown");
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}
