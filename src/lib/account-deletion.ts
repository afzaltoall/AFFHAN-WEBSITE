import { prisma } from "@/lib/prisma";
import { customerLoginKey } from "@/lib/password";

/**
 * A customer deleting their own account, from the app's Settings or the website's /delete-account/ (2026-12-03: Google
 * Play asks every app that makes accounts to let people delete them in the app and on the web, and the Privacy Policy
 * had promised deletion with no way to do it).
 *
 * One transaction removes the account and everything that is only the account's:
 *   - the MobileUser row: name, email, mobile, password hash, Google id, picture, company and address;
 *   - by the schema's cascades, its sessions on every device (the website's cookie and the app's token are the same
 *     table, so both stop working at once), the phones and browsers signed up for its notifications (AppPushDevice,
 *     WebPushSubscription) and the record of product suggestions sent to them (ProductNotice), its saved and viewed
 *     products, its record of its own
 *     changes, and the old app inquiries table's rows (none on production);
 *   - its password reset codes, and its failed sign-ins (the lockout's rows), which name it by its email.
 *
 * Kept, by the schema's SetNull, as the schema says they must be: the quote requests, freight requests and trip
 * applications it sent stay the team's records, with the details typed in them, no longer linked to an account
 * (lib/site-legal.ts says so, and says to email us to have them deleted too). A Supplier Centre account on the same
 * address is a separate account and stays (its codes and lockout rows are named apart: SUPPLIER_*, "supplier:").
 */
export async function deleteCustomerAccount(user: { id: string; email: string | null }): Promise<void> {
  const email = user.email?.trim().toLowerCase() || null;
  await prisma.$transaction([
    ...(email
      ? [
          prisma.emailOtp.deleteMany({ where: { email, purpose: "PASSWORD_RESET" } }),
          prisma.loginAttempt.deleteMany({ where: { email: customerLoginKey(email) } }),
        ]
      : []),
    prisma.mobileUser.delete({ where: { id: user.id } }),
  ]);
}

/** The words the app and the website send to say the person confirmed, so nothing deletes an account by accident. */
export const DELETE_CONFIRMATION = "DELETE";
