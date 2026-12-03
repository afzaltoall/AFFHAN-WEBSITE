import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { FooterSection } from "@/components/sections/FooterSection";
import { itemText, type LegalBlock, type LegalDocument } from "@/lib/site-legal";
import { legalIcon } from "./legal-icons";
import { LegalToc } from "./LegalToc";
import "./legal.css";

/**
 * The website's Terms & Conditions or Privacy Policy (lib/site-legal.ts holds the text, which the app reads too), in
 * the pages' own design: the dark title band, the contents list on a computer, a glass card a section.
 *
 * Drawn on the server, every section as it is (2026-12-03). The cards used to come in with framer-motion as each was
 * scrolled into view, so until the page's scripts had run they were invisible, on a slow connection too, and printing
 * or saving the page as a PDF before scrolling it kept only the cards already seen (the live pages printed 65 of their
 * 197 blocks of text, and 57 of 147). The title band comes in by CSS, which needs no script; print shows the document
 * alone (legal.css).
 */
export function LegalDocumentPage({ doc, badge }: { doc: LegalDocument; badge: { icon: LucideIcon; text: string } }) {
  const Badge = badge.icon;
  return (
    <main data-legal-doc={doc.slug} className="relative min-h-screen bg-slate-50/50 text-slate-800">
      <section className="legal-hero relative overflow-hidden bg-gradient-to-b from-[#0b161b] to-[#081115] py-20 md:py-28 text-center px-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(36,91,109,0.15),transparent_70%)] pointer-events-none" />
        <div className="relative z-10 max-w-4xl mx-auto mt-8">
          <div
            className="legal-rise legal-no-print inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#245B6D]/20 border border-[#245B6D]/30 text-[#3cd5f7] text-xs font-semibold uppercase tracking-wider mb-4"
            style={{ "--legal-from": "-20px" } as CSSProperties}
          >
            <Badge className="w-4.5 h-4.5" /> {badge.text}
          </div>
          <h1 className="legal-rise text-4xl md:text-5xl lg:text-6xl font-extrabold text-white tracking-tight" style={{ animationDelay: "0.1s" }}>
            {doc.title}
          </h1>
          <div className="legal-line legal-no-print w-16 h-1 bg-[#3cd5f7] rounded-full mx-auto mt-6" />
          <p className="legal-rise mt-6 text-slate-300 text-base md:text-lg max-w-2xl mx-auto font-light leading-relaxed" style={{ "--legal-from": "0px", animationDelay: "0.3s" } as CSSProperties}>
            {doc.lead}
          </p>
          <p className="legal-updated mt-3 text-sm text-slate-400">Last updated {doc.updated}</p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-14 py-16 md:py-24">
        <div className="flex flex-col lg:flex-row gap-12">
          <aside className="legal-no-print hidden lg:block w-72 shrink-0">
            <LegalToc
              doc={doc.slug}
              sections={doc.sections.map((s) => ({ id: s.id, title: s.title }))}
              label={doc.slug === "privacy" ? "Privacy policy quick navigation" : "Terms and conditions quick navigation"}
            />
          </aside>

          <div className="flex-1 max-w-4xl">
            <div className="space-y-8 md:space-y-12">
              {doc.sections.map((s) => {
                const Icon = legalIcon(doc.slug, s.id);
                return (
                  <section id={s.id} key={s.id} className="legal-section liquid-glass-card p-6 md:p-10 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-[#245B6D]/5 to-transparent rounded-bl-full pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                    <div className="legal-head flex items-center gap-4 mb-6">
                      <div className="legal-no-print flex h-12 w-12 items-center justify-center rounded-xl bg-[#245B6D]/10 text-[#245B6D] transition-transform duration-300 group-hover:scale-110">
                        <Icon className="w-6 h-6" />
                      </div>
                      <div>
                        <h2 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight group-hover:text-[#245B6D] transition-colors duration-200">
                          {s.title}
                        </h2>
                        {/* slate-500, not 400: the grey line under each title read at 2.56:1 on the card, under the 4.5:1 text needs. */}
                        <p className="text-xs md:text-sm text-slate-500 mt-0.5">{s.description}</p>
                      </div>
                    </div>

                    <Blocks blocks={s.content} />

                    {s.action && (
                      <div className="legal-no-print mt-8 pt-6 border-t border-slate-100 flex flex-wrap gap-4">
                        <a href={s.action.href} className="inline-flex items-center gap-2 text-sm font-semibold text-[#245B6D] hover:text-[#19414e] transition-colors">
                          {s.action.text}
                          <ArrowUpRight className="w-4 h-4" />
                        </a>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="legal-no-print">
        <FooterSection />
      </div>
    </main>
  );
}

/** A section's paragraphs, lists and small headings, in the cards' type. The website shows every one. */
function Blocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <div className="space-y-4 text-slate-600 leading-relaxed text-sm md:text-base">
      {blocks.map((b, i) =>
        "h" in b ? (
          <h3 key={i} className="pt-2 text-sm md:text-base font-semibold text-slate-900">
            {b.h}
          </h3>
        ) : "list" in b ? (
          <ul key={i} className="list-disc space-y-2 pl-5 marker:text-[#245B6D]">
            {b.list.map((item) => (
              <li key={itemText(item)}>{itemText(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.p}
            {b.link && (
              <a href={b.link.href} className="font-semibold text-[#245B6D] hover:text-[#19414e] transition-colors">
                {b.link.text}
              </a>
            )}
            {b.after}
          </p>
        ),
      )}
    </div>
  );
}
