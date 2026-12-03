import { Shield } from "lucide-react";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { PRIVACY_POLICY } from "@/lib/site-legal";

/**
 * The website's and the app's Privacy Policy (the Free China Business Trip has its own, lib/trip-legal.ts). Its text is
 * lib/site-legal.ts, which the app reads as well (/api/mobile/legal/privacy/): change a form, a cookie, a provider, an
 * email or what the app keeps on the phone, and change it there, with its date.
 */
export default function PrivacyPolicyPage() {
  return <LegalDocumentPage doc={PRIVACY_POLICY} badge={{ icon: Shield, text: "Trust & Compliance" }} />;
}
