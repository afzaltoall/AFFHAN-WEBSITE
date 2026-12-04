import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { FooterSection } from "@/components/sections/FooterSection";
import { DeleteAccountPanel } from "@/components/account/DeleteAccountPanel";
import "@/components/legal/legal.css";

/**
 * How a customer deletes their AFFHAN account, and what happens to their information (2026-12-03). Google Play asks
 * every app that makes accounts for a web page like this one (the store listing links to it), as well as a way in the
 * app; the Privacy Policy's "Deleting your account" says the same (lib/site-legal.ts), so change the two together.
 *
 * Open to everyone: someone signed out reads the ways to do it and is offered the sign-in, which brings them back here;
 * someone signed in can delete their account on the page (DeleteAccountPanel, POST /api/account/delete/).
 */
export const metadata: Metadata = {
  title: "Delete your account | AFFHAN",
  description: "Delete your AFFHAN account in the app or on the website, and what happens to your information when you do.",
  alternates: { canonical: "https://affhan.com/delete-account/" },
};

export default function DeleteAccountPage() {
  return (
    <main data-legal-doc="delete-account" className="relative min-h-screen bg-slate-50/50 text-slate-800">
      <section className="legal-hero relative overflow-hidden bg-gradient-to-b from-[#0b161b] to-[#081115] py-20 md:py-24 text-center px-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(36,91,109,0.15),transparent_70%)] pointer-events-none" />
        <div className="relative z-10 max-w-3xl mx-auto mt-8">
          <div className="legal-rise legal-no-print inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#245B6D]/20 border border-[#245B6D]/30 text-[#3cd5f7] text-xs font-semibold uppercase tracking-wider mb-4">
            <Trash2 className="w-4 h-4" /> Your account
          </div>
          <h1 className="legal-rise text-4xl md:text-5xl font-extrabold text-white tracking-tight" style={{ animationDelay: "0.1s" }}>
            Delete your account
          </h1>
          <p className="legal-rise mt-6 text-slate-300 text-base md:text-lg max-w-2xl mx-auto font-light leading-relaxed" style={{ animationDelay: "0.2s" }}>
            How to delete your AFFHAN account, in the app or here, and what happens to your information when you do.
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 md:py-16 space-y-6 md:space-y-8">
        <DeleteAccountPanel />

        <Card title="In the AFFHAN app">
          <ol className="list-decimal space-y-2 pl-5 marker:text-[#245B6D]">
            <li>Open the AFFHAN app and go to My AFFHAN.</li>
            <li>Tap Settings, the gear at the top of the screen.</li>
            <li>Tap Delete account, and confirm.</li>
          </ol>
        </Card>

        <Card title="By email">
          <p>
            You can also email{" "}
            <a href="mailto:info@affhan.com?subject=Delete%20my%20account" className="font-semibold text-[#245B6D] hover:text-[#19414e]">
              info@affhan.com
            </a>{" "}
            from the email address on your account and ask us to delete it. We may ask you to confirm who you are, and we will reply within 30 days.
          </p>
        </Card>

        <Card title="What is deleted">
          <p>Deleting your account deletes, at once and for good:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-[#245B6D]">
            <li>your account: your name, email address, mobile number, password, company and address, and its link to your Google account;</li>
            <li>your saved and recently viewed products; and</li>
            <li>your sign-ins, on every device, in the app and on the website, and the app&rsquo;s notifications to them.</li>
          </ul>
        </Card>

        <Card title="What we keep">
          <ul className="list-disc space-y-2 pl-5 marker:text-[#245B6D]">
            <li>
              Quote requests and shipping requests you have already sent are kept as our business records, with the details you gave in them, but they
              are no longer linked to an account. To have them deleted as well, email info@affhan.com.
            </li>
            <li>Applications for the Free China Business Trip are kept under the trip&apos;s own Privacy Policy.</li>
            <li>A Supplier Centre account is separate from your customer account. To delete it, email info@affhan.com.</li>
          </ul>
          <p>
            Our{" "}
            <a href="/privacy-policy/#rights" className="font-semibold text-[#245B6D] hover:text-[#19414e]">
              Privacy Policy
            </a>{" "}
            explains what we collect and how long we keep it.
          </p>
        </Card>
      </div>

      <div className="legal-no-print">
        <FooterSection />
      </div>
    </main>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="legal-section liquid-glass-card p-6 md:p-8">
      <h2 className="legal-head text-lg md:text-xl font-bold text-slate-900 tracking-tight mb-4">{title}</h2>
      <div className="space-y-4 text-slate-600 leading-relaxed text-sm md:text-base">{children}</div>
    </section>
  );
}
