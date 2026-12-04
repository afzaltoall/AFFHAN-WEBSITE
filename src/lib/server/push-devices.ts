import "server-only";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * The phones signed up for the app's notifications (AppPushDevice; the owner, 2026-12-04), in plain SQL as the
 * Instagram task's tables are: a localhost needs no `prisma generate` for them, and a database without the table
 * (pushTablesMissing) answers as if no phone had signed up.
 *
 * A row is one phone's Firebase token, tied to the sign-in it came with (MobileSession): signing out, the sign-in
 * ending or the account being deleted removes it (ON DELETE CASCADE), and a sign-in that has ended is never sent to
 * even before its row is gone. The tokens never leave the server and are never logged.
 */

export const PUSH_PLATFORMS = ["ANDROID", "IOS"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Phones an account may have signed up at once; the newest are kept. Room for someone's phones and a tablet or two. */
export const DEVICES_PER_ACCOUNT = 10;

/** A Firebase registration token as the app sends it: letters, digits and - _ : . only. */
export function readPushToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  return token.length >= 32 && token.length <= 4096 && /^[A-Za-z0-9_:.-]+$/.test(token) ? token : null;
}

export function readPushPlatform(value: unknown): PushPlatform | null {
  const platform = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (PUSH_PLATFORMS as readonly string[]).includes(platform) ? (platform as PushPlatform) : null;
}

/** Whether an error is the push tables not being there yet: the migration not applied to this database. */
export function pushTablesMissing(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${(error as { code?: unknown }).code ?? ""}` : String(error);
  return /relation "(AppPushDevice|InquiryNotice|ProductNotice)" does not exist|42P01/.test(text);
}

/**
 * Sign this phone up for the account's notifications. A token is one phone, so a token already here moves to this
 * sign-in: an app switching accounts is told about the one it shows. Keeps the account's newest DEVICES_PER_ACCOUNT.
 */
export async function registerPushDevice(device: { token: string; platform: PushPlatform; sessionId: string; userId: string }): Promise<void> {
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO "AppPushDevice" ("id", "token", "platform", "sessionId", "userId", "createdAt", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${device.token}, ${device.platform}, ${device.sessionId}, ${device.userId}, now(), now())
      ON CONFLICT ("token") DO UPDATE
        SET "platform" = EXCLUDED."platform", "sessionId" = EXCLUDED."sessionId", "userId" = EXCLUDED."userId", "updatedAt" = now()`,
    prisma.$executeRaw`
      DELETE FROM "AppPushDevice"
      WHERE "userId" = ${device.userId}
        AND "id" NOT IN (
          SELECT "id" FROM "AppPushDevice" WHERE "userId" = ${device.userId} ORDER BY "updatedAt" DESC, "id" DESC LIMIT ${DEVICES_PER_ACCOUNT}
        )`,
  ]);
}

/** The phone no longer wants this account's notifications (turned off, or signing out). Only the account's own token. */
export async function forgetPushDevice(device: { token: string; userId: string }): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "AppPushDevice" WHERE "token" = ${device.token} AND "userId" = ${device.userId}`;
}

/** The tokens to tell an account's news to: phones signed in to it now, on an account that is active. */
export async function pushTokensOf(userId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ token: string }[]>`
    SELECT d."token"
    FROM "AppPushDevice" d
    JOIN "MobileSession" s ON s."id" = d."sessionId" AND s."userId" = d."userId"
    JOIN "MobileUser" u ON u."id" = d."userId"
    WHERE d."userId" = ${userId} AND s."expiresAt" > now() AND u."accountStatus" = 'ACTIVE'
    ORDER BY d."updatedAt" DESC
    LIMIT ${DEVICES_PER_ACCOUNT}`;
  return rows.map((r) => r.token);
}

/** Tokens FCM says are dead (the app uninstalled, or its data cleared). */
export async function forgetPushTokens(tokens: readonly string[]): Promise<void> {
  if (!tokens.length) return;
  await prisma.$executeRaw`DELETE FROM "AppPushDevice" WHERE "token" = ANY(${[...tokens]}::text[])`;
}
