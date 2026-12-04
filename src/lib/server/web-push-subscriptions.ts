import "server-only";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { pushEndpointAllowed, type BrowserSubscription } from "@/lib/server/web-push";

/**
 * The browsers signed up for the website's notifications (WebPushSubscription; the owner, 2026-12-04), in plain SQL as
 * the app's phones are (lib/server/push-devices.ts): a localhost needs no `prisma generate`, and a database without the
 * table (webPushTableMissing) answers as if no browser had signed up.
 *
 * A row is one browser's subscription (the push service's address for it, and the keys that let only that browser read
 * a message), tied to the website sign-in it came with (MobileSession): signing out, the sign-in ending or the account
 * being deleted removes it (ON DELETE CASCADE), and a sign-in that has ended is never sent to even before its row is
 * gone. They never leave the server and are never logged.
 */

/** Browsers an account may have signed up at once; the newest are kept. */
export const BROWSERS_PER_ACCOUNT = 10;

/** The subscription a browser hands over (PushSubscription.toJSON()), or null when it is not one we can send to. */
export function readSubscription(value: unknown): BrowserSubscription | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } | null };
  const endpoint = typeof raw.endpoint === "string" ? raw.endpoint.trim() : "";
  const p256dh = typeof raw.keys?.p256dh === "string" ? raw.keys.p256dh.trim().replace(/=+$/, "") : "";
  const auth = typeof raw.keys?.auth === "string" ? raw.keys.auth.trim().replace(/=+$/, "") : "";
  if (!pushEndpointAllowed(endpoint)) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(p256dh) || !/^[A-Za-z0-9_-]+$/.test(auth)) return null;
  const point = Buffer.from(p256dh, "base64url");
  if (point.length !== 65 || point[0] !== 0x04 || Buffer.from(auth, "base64url").length !== 16) return null;
  return { endpoint, p256dh, auth };
}

/** A push service's address, as a browser names its subscription when it signs off. */
export function readEndpoint(value: unknown): string | null {
  const endpoint = typeof value === "string" ? value.trim() : "";
  return pushEndpointAllowed(endpoint) ? endpoint : null;
}

/** Whether an error is the table not being there yet: the migration not applied to this database. */
export function webPushTableMissing(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${(error as { code?: unknown }).code ?? ""}` : String(error);
  return /relation "WebPushSubscription" does not exist|42P01/.test(text);
}

/**
 * Sign this browser up for the account's notifications. A subscription is one browser, so one already here moves to
 * this sign-in (someone else signing in on the same computer is told about their own requests, never the last
 * person's). Keeps the account's newest BROWSERS_PER_ACCOUNT.
 */
export async function registerWebPush(browser: BrowserSubscription & { sessionId: string; userId: string }): Promise<void> {
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO "WebPushSubscription" ("id", "endpoint", "p256dh", "auth", "sessionId", "userId", "createdAt", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${browser.endpoint}, ${browser.p256dh}, ${browser.auth}, ${browser.sessionId}, ${browser.userId}, now(), now())
      ON CONFLICT ("endpoint") DO UPDATE
        SET "p256dh" = EXCLUDED."p256dh", "auth" = EXCLUDED."auth", "sessionId" = EXCLUDED."sessionId",
            "userId" = EXCLUDED."userId", "updatedAt" = now()`,
    prisma.$executeRaw`
      DELETE FROM "WebPushSubscription"
      WHERE "userId" = ${browser.userId}
        AND "id" NOT IN (
          SELECT "id" FROM "WebPushSubscription" WHERE "userId" = ${browser.userId} ORDER BY "updatedAt" DESC, "id" DESC LIMIT ${BROWSERS_PER_ACCOUNT}
        )`,
  ]);
}

/**
 * Whether this browser is signed up for this account through this sign-in now: only then is it sent to (browsersOf
 * joins the sign-in), so one left under an ended sign-in counts as not signed up, and the browser signs up again. There
 * is no Turn off (the owner, 2026-12-04: the browser's own question is the only switch): a customer who wants none
 * blocks them in the browser, and forgetEndpoints lets the browser go when its push service says the subscription is gone.
 */
export async function webPushIsOn(browser: { endpoint: string; userId: string; sessionId: string }): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ on: number }[]>`
    SELECT 1 AS "on" FROM "WebPushSubscription"
    WHERE "endpoint" = ${browser.endpoint} AND "userId" = ${browser.userId} AND "sessionId" = ${browser.sessionId}
    LIMIT 1`;
  return rows.length > 0;
}

/** The browsers to tell an account's news to: signed in to it now, on an account that is active. */
export async function browsersOf(userId: string): Promise<BrowserSubscription[]> {
  return prisma.$queryRaw<BrowserSubscription[]>`
    SELECT w."endpoint", w."p256dh", w."auth"
    FROM "WebPushSubscription" w
    JOIN "MobileSession" s ON s."id" = w."sessionId" AND s."userId" = w."userId"
    JOIN "MobileUser" u ON u."id" = w."userId"
    WHERE w."userId" = ${userId} AND s."expiresAt" > now() AND u."accountStatus" = 'ACTIVE'
    ORDER BY w."updatedAt" DESC
    LIMIT ${BROWSERS_PER_ACCOUNT}`;
}

/** Subscriptions the push service says are gone (the browser unsubscribed, or its subscription expired). */
export async function forgetEndpoints(endpoints: readonly string[]): Promise<void> {
  if (!endpoints.length) return;
  await prisma.$executeRaw`DELETE FROM "WebPushSubscription" WHERE "endpoint" = ANY(${[...endpoints]}::text[])`;
}
