"use client";

import { useEffect, useState } from "react";
import { legalIcon } from "./legal-icons";

/**
 * The contents list beside the Terms and the Privacy Policy, on a computer: the section in view marked, a press
 * scrolling to its section. The only part of those pages that needs the browser's scripts; the text itself is drawn
 * on the server (LegalDocumentPage).
 */
export function LegalToc({ doc, sections, label }: { doc: "privacy" | "terms"; sections: { id: string; title: string }[]; label: string }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const onScroll = () => {
      const at = window.scrollY + 200;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && at >= el.offsetTop && at < el.offsetTop + el.offsetHeight) {
          setActive(s.id);
          break;
        }
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sections]);

  const go = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    window.scrollTo({ top: el.offsetTop - 120, behavior: "smooth" });
    setActive(id);
  };

  return (
    <div className="sticky top-28 liquid-glass-card p-6">
      <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4 px-2">Table of Contents</h3>
      <nav className="space-y-1" aria-label={label}>
        {sections.map((s) => {
          const Icon = legalIcon(doc, s.id);
          const on = active === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => go(s.id)}
              className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left text-sm font-medium transition-all duration-200 cursor-pointer ${
                on ? "bg-[#245B6D]/5 text-[#245B6D] shadow-sm border-l-4 border-[#245B6D] pl-2" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${on ? "text-[#245B6D]" : "text-slate-500"}`} />
              <span className="truncate">{s.title}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
