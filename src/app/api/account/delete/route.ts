import { NextResponse } from "next/server";
import { extractBearerToken, mobileSessionOf } from "@/lib/mobile-auth";
import { clearSessionCookie } from "@/lib/web-session";
import { DELETE_CONFIRMATION, deleteCustomerAccount } from "@/lib/account-deletion";

export const dynamic = "force-dynamic";

/**
 * A customer deletes their own account (lib/account-deletion.ts says what goes and what stays).
 *
 *   POST /api/account/delete/       with the slash
 *   Authorization: Bearer <token>   the app; or the website's own cookie
 *   { "confirm": "DELETE" }         sent only after the person has confirmed on the screen
 *
 *   200 { deleted: true }   the account is gone, every one of its sign-ins with it; the website's cookie is cleared
 *   400 { error }           no confirmation
 *   401 { error }           no session, or it has ended
 *   403 { error }           a browser's request from another site
 *   500 { error }           nothing was deleted
 *
 * The session decides whose account this is; nothing in the body can name another. A browser's request must come from
 * this site: the cookie's SameSite=Lax already keeps it off other sites' forms, and an act that can't be undone says so
 * out loud as well. The app's Bearer token is never sent by a browser on its own, so it needs no such check.
 */
export async function POST(request: Request) {
  const session = await mobileSessionOf(request).catch(() => null);
  if (!session) return NextResponse.json({ error: "Sign in to delete your account." }, { status: 401 });

  if (!extractBearerToken(request) && !fromThisSite(request)) {
    return NextResponse.json({ error: "Delete your account from affhan.com itself." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== DELETE_CONFIRMATION) {
    return NextResponse.json({ error: "Confirm that you want to delete your account." }, { status: 400 });
  }

  try {
    await deleteCustomerAccount(session.user);
  } catch (error) {
    console.error("account delete failed:", error instanceof Error ? `${error.name}: ${error.message.split("\n")[0]}` : "unknown");
    return NextResponse.json({ error: "Your account was not deleted. Please try again." }, { status: 500 });
  }

  return clearSessionCookie(NextResponse.json({ deleted: true }));
}

/** The browser says the request came from this site's own pages. */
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
