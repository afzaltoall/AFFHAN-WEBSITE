import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { authSecretOrNull } from "@/lib/secrets";
import { isInstagramCeoKey } from "@/lib/instagram-ceo-token";
import { instagramBoard, isMissingInstagramTables } from "@/lib/server/instagram-task";
import { ceoViewOf } from "@/lib/instagram-task-shared";
import { CeoInstagramView } from "@/components/instagram/CeoInstagramView";
import { INTRO_FIRST_PAINT } from "@/components/instagram/ceo-intro";
import { FirstPaintScript } from "@/components/admin/FirstPaintScript";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Instagram task · AFFHAN",
  robots: { index: false, follow: false, nocache: true },
  // The key is in the address: an Instagram profile opened from here is never told where it came from.
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: "#f5f5f7" };

/**
 * The CEO's view of the Instagram task (the owner, 2026-12-30: "avaruku naa admin access thara mudiyadhu ... link send
 * paniduven ... yarula evalo task complete panirukanga paakura maari"): everyone's accounts, counts and checks, opened
 * by the key in its address alone (lib/instagram-ceo-token.ts), no sign-in. Outside the console's layout, so no rail
 * and no session countdown. It only reads: no email, no password, no press that changes anything. A wrong key is a
 * plain 404, as if the page were not here.
 */
export default async function CeoInstagramPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!isInstagramCeoKey(key, authSecretOrNull())) notFound();
  let view;
  try {
    view = ceoViewOf(await instagramBoard());
  } catch (e) {
    if (!isMissingInstagramTables(e)) throw e;
    notFound();
  }
  return (
    <>
      <FirstPaintScript code={INTRO_FIRST_PAINT} />
      <CeoInstagramView view={view} />
    </>
  );
}
