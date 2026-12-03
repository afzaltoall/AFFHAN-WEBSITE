import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertOctagon,
  Ban,
  Building2,
  Camera,
  ClipboardList,
  Clock,
  Cookie,
  Copyright,
  Database,
  ExternalLink,
  Factory,
  FileText,
  HelpCircle,
  Landmark,
  Lock,
  Mail,
  MailCheck,
  Package,
  RefreshCw,
  Scale,
  Ship,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
  Users,
} from "lucide-react";

/**
 * Each section's icon on the website's Terms and Privacy Policy, by the section's id (lib/site-legal.ts keeps the text
 * as plain data, which the app reads too). Shared by the server-drawn page and its client-side contents list.
 */
const BY_DOC: Record<"privacy" | "terms", Record<string, LucideIcon>> = {
  privacy: {
    "who-we-are": Building2,
    "info-collect": Database,
    "info-use": Activity,
    "who-sees": Users,
    emails: MailCheck,
    cookies: Cookie,
    "data-security": Lock,
    retention: Clock,
    rights: UserCheck,
    children: ShieldCheck,
    changes: RefreshCw,
    "contact-us": Mail,
  },
  terms: {
    acceptance: ClipboardList,
    "what-we-do": Package,
    quotes: FileText,
    account: User,
    "photo-search": Camera,
    cargo: Ship,
    suppliers: Factory,
    "acceptable-use": Ban,
    content: Copyright,
    "other-services": ExternalLink,
    disclaimer: Scale,
    limitations: AlertOctagon,
    changes: RefreshCw,
    law: Landmark,
    privacy: Shield,
    "contact-info": HelpCircle,
  },
};

export function legalIcon(doc: "privacy" | "terms", sectionId: string): LucideIcon {
  return BY_DOC[doc][sectionId] ?? FileText;
}
