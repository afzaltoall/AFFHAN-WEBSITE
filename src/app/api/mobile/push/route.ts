import { NextResponse } from "next/server";
import { mobileSessionOf } from "@/lib/mobile-auth";
import { checkPushDeviceRateLimit, limitReached } from "@/lib/rate-limit";
import {
  forgetPushDevice,
  pushTablesMissing,
  readPushPlatform,
  readPushToken,
  registerPushDevice,
} from "@/lib/server/push-devices";

export const dynamic = "force-dynamic";

/**
 * The app signs this phone up for the signed-in account's notifications, or off them (the owner, 2026-12-04: "we do
 * the notifications"; lib/inquiry-news.ts sends them).
 *
 *   POST   /api/mobile/push/      with the slash, as the app's other calls
 *   Authorization: Bearer <session token>
 *   { "token": "<the phone's Firebase token>", "platform": "ANDROID" }     POST: sign up (IOS, later)
 *   { "token": "<the phone's Firebase token>" }                            DELETE: sign off
 *
 *   200 { ok: true }
 *   400 { error }   no token, or not a Firebase token; no platform
 *   401 { error }   no session, or it has ended; or the website's cookie (its browsers sign up at /api/web/push/)
 *   429 { error, reason: "rate_limited", retryAfterSeconds }   60 an hour per account
 *   503 { error }   this database has no notification tables yet
 *
 * The app signs up at every start and sign-in while notifications are allowed, and off when they are turned off.
 * Signing out needs nothing: the sign-in ending takes its phone with it (AppPushDevice, ON DELETE CASCADE). The session
 * decides the account; the body never names one.
 */
export async function POST(request: Request) {
  const read = await readRequest(request);
  if ("refused" in read) return read.refused;
  const token = readPushToken(read.body?.token);
  if (!token) return NextResponse.json({ error: "That is not a notification token." }, { status: 400 });
  const platform = readPushPlatform(read.body?.platform);
  if (!platform) return NextResponse.json({ error: "Say which platform: ANDROID or IOS." }, { status: 400 });
  try {
    await registerPushDevice({ token, platform, sessionId: read.sessionId, userId: read.userId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: Request) {
  const read = await readRequest(request);
  if ("refused" in read) return read.refused;
  const token = readPushToken(read.body?.token);
  if (!token) return NextResponse.json({ error: "That is not a notification token." }, { status: 400 });
  try {
    await forgetPushDevice({ token, userId: read.userId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

type Read = { refused: NextResponse } | { userId: string; sessionId: string; body: { token?: unknown; platform?: unknown } | null };

async function readRequest(request: Request): Promise<Read> {
  const session = await mobileSessionOf(request);
  // The app's Bearer sign-in only: a cookie must not sign a phone up (the website's browsers have /api/web/push/).
  if (!session || !session.bearer) {
    return { refused: NextResponse.json({ error: "Sign in to the app to get notifications." }, { status: 401 }) };
  }
  const limit = await checkPushDeviceRateLimit(session.user.id);
  if (!limit.success) return { refused: limitReached("This account has changed its notifications many times in the last hour.", limit) };
  const body = await request.json().catch(() => null);
  return { userId: session.user.id, sessionId: session.sessionId, body: body && typeof body === "object" ? body : null };
}

function failed(error: unknown) {
  if (pushTablesMissing(error)) {
    return NextResponse.json({ error: "Notifications aren't available yet." }, { status: 503 });
  }
  console.error("push device error:", error instanceof Error ? error.name : "unknown");
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}
