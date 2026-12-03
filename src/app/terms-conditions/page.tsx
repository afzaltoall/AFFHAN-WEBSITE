import { FileText } from "lucide-react";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { TERMS } from "@/lib/site-legal";

/**
 * The website's and the app's Terms & Conditions (the Free China Business Trip has its own, lib/trip-legal.ts): an
 * inquiry-only sourcing service with no prices, cart or payments; quote requests that are not orders; accounts; photo
 * search; cargo tracking; the Supplier Centre; Indian law and Chennai's courts. Its text is lib/site-legal.ts, which the
 * app reads as well (/api/mobile/legal/terms/).
 */
export default function TermsConditionsPage() {
  return <LegalDocumentPage doc={TERMS} badge={{ icon: FileText, text: "Legal Agreement" }} />;
}
