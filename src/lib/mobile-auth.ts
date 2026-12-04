import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * How long a sign-in lasts, for the app and the website alike.
 *
 * Absolute, not sliding: verifyMobileSession never moves expiresAt forward, so
 * this counts from the moment of signing in and the customer signs in again on
 * the thirtieth day however much they used it. Changing that is a decision,
 * not a tidy-up — the value here only says how long.
 *
 * It lives in this module because this is where sessions are made. The app's
 * sign-in routes once wrote their own 30 each, so changing one number would
 * have moved the website and left the app behind.
 */
export const SESSION_DAYS = 30;

export const MOBILE_TOKEN_BYTES = 32;

/**
 * Generates a cryptographically secure random token for a mobile session.
 * Returns both the raw token (to send to the client) and its SHA-256 hash (to store in the database).
 */
export function generateMobileSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(MOBILE_TOKEN_BYTES).toString("base64url");
  const tokenHash = hashMobileToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Hashes a given raw token using SHA-256 for secure database lookup.
 */
export function hashMobileToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Extracts the Bearer token from the Request headers.
 */
export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.substring(7);
}

/**
 * The website's session cookie.
 *
 * A browser cannot hold a Bearer token the way the app does: anywhere script
 * can read it, an XSS can read it too. So the same session token travels as an
 * httpOnly cookie instead — same table, same hash, same expiry, only a
 * different envelope.
 *
 * Named apart from the admin console's `affhan_session`, because these are
 * different populations with different privileges and must never be mistaken
 * for one another.
 */
export const WEB_SESSION_COOKIE = "affhan_user";

export function webSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    // Lax rather than Strict: a customer following a link to a product from
    // an email or search result should already be signed in when they land,
    // and Lax still withholds the cookie from cross-site POSTs.
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

/** The raw token from the website cookie, if the request carries one. */
export function extractSessionCookie(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === WEB_SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * Verifies a customer session from the request.
 *
 * Accepts either envelope: the app's `Authorization: Bearer`, or the website's
 * httpOnly cookie. Both carry the same opaque token against the same
 * MobileSession row, so a customer is one account whichever they signed in on.
 *
 * The header is checked first. If a request somehow carries both, the explicit
 * one wins over the one the browser attached on its own.
 */
export async function verifyMobileSession(request: Request) {
  return (await mobileSessionOf(request))?.user ?? null;
}

/**
 * The signed-in customer and where they are signed in: APP for the AFFHAN app, WEB for the website (the Capacitor
 * shell loads the website, so it is WEB too). From the session's own platform; a session from before that column
 * goes by its envelope, since only the app sends a Bearer token.
 */
export async function mobileSessionOf(request: Request) {
  const bearer = extractBearerToken(request);
  const rawToken = bearer ?? extractSessionCookie(request);
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashMobileToken(rawToken);

  const session = await prisma.mobileSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) {
    return null;
  }

  // Check expiration
  if (session.expiresAt < new Date()) {
    // Optionally clean up expired session
    await prisma.mobileSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  // Check if account is suspended
  if (session.user.accountStatus !== "ACTIVE") {
    return null;
  }

  const platform: "APP" | "WEB" = session.platform === "APP" || session.platform === "WEB" ? session.platform : bearer ? "APP" : "WEB";
  // sessionId: the sign-in itself, for what lives and ends with it (the phone signed up for notifications).
  return { user: session.user, platform, sessionId: session.id, bearer: bearer !== null };
}
