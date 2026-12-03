import { NextResponse } from "next/server";
import { SITE_LEGAL, forApp } from "@/lib/site-legal";

/**
 * The Privacy Policy and the Terms & Conditions for the app to draw as its own screens (2026-12-03): the app had opened
 * the website's pages in a browser view, with the site's search bar, its tabs and "Sign in to track your quotes" round
 * them, to someone signed in to the app.
 *
 *   GET /api/mobile/legal/privacy/    GET /api/mobile/legal/terms/      with the slash, as the app's other calls
 *
 *   200 { document }   lib/site-legal.ts forApp: the same text as the pages, without what concerns only the website
 *   404               any other name
 *
 * Built once with the site (the text changes only with a release), so it is served as a file.
 */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(SITE_LEGAL).map((doc) => ({ doc }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const found = SITE_LEGAL[doc as keyof typeof SITE_LEGAL];
  if (!found) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ document: forApp(found) });
}
