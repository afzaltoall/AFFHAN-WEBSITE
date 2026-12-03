import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateMobileSessionToken, SESSION_DAYS } from "@/lib/mobile-auth";
import { checkPasswordStrength, hashPassword } from "@/lib/password";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX = 100;

/**
 * The app's sign-up: name, email and password, signed in at once with the app's token. The mobile number is asked for
 * afterwards, in the app's "Complete your profile" (POST /api/mobile/account/phone/).
 *
 *   POST /api/mobile/auth/register/
 *   { "firstName", "lastName"?, "email", "password" }      the app since 2026-12-03
 *   { "name", "email", "password" }                        earlier builds: one name, kept as it is
 *
 *   200 { token, user }   400 { error }   409 { error } the email has an account   500 { error }
 *
 * Held to the website's sign-up rules (/api/web/auth/signup/), 2026-12-03: the two halves of the name stored (the app's
 * profile card asked "Add your full name" seconds after someone had typed it, because only the joined name was kept),
 * the email's shape, the website's password rule (lib/password-rules.ts) on the server as well as in the form, and the
 * email's unique index answered as a reason rather than a 500.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

    const firstName = text(body.firstName).slice(0, NAME_MAX);
    const lastName = text(body.lastName).slice(0, NAME_MAX);
    const name = [firstName, lastName].filter(Boolean).join(" ") || text(body.name).slice(0, NAME_MAX * 2);
    if (!name) return NextResponse.json({ error: "Enter your name." }, { status: 400 });

    const email = text(body.email).toLowerCase();
    if (!email) return NextResponse.json({ error: "Enter your email address." }, { status: 400 });
    if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

    const password = typeof body.password === "string" ? body.password : "";
    const strength = checkPasswordStrength(password);
    if (!strength.ok) return NextResponse.json({ error: strength.error }, { status: 400 });

    // Checked first for the reason; the unique index (P2002 below) is the guarantee when two arrive together.
    if (await prisma.mobileUser.findUnique({ where: { email }, select: { id: true } })) {
      return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 });
    }

    let user;
    try {
      user = await prisma.mobileUser.create({
        data: {
          name,
          firstName: firstName || null,
          lastName: lastName || null,
          email,
          passwordHash: await hashPassword(password),
          authProvider: "EMAIL",
          lastLoginAt: new Date(),
          loginCount: 1,
        },
      });
    } catch (e) {
      if ((e as { code?: string })?.code === "P2002") {
        return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 });
      }
      throw e;
    }

    const { rawToken, tokenHash } = generateMobileSessionToken();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + SESSION_DAYS);
    await prisma.mobileSession.create({
      data: {
        // Stamped so the admin lists can tell an app session from a browser one without inferring it from a missing
        // value.
        platform: "APP",
        tokenHash,
        userId: user.id,
        expiresAt,
      },
    });

    return NextResponse.json({
      token: rawToken,
      user: {
        id: user.id,
        name: user.name,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        authProvider: user.authProvider,
      },
    });
  } catch (error) {
    console.error("Mobile Register Error:", error instanceof Error ? error.message.split("\n")[0] : "unknown");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
