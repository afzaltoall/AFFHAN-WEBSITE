"use client";

import { Footer } from "@/components/ui/footer";

import { InstagramIcon, LinkedinIcon, YouTubeIcon, FacebookIcon, TiktokIcon, TwitterXIcon } from "@/components/ui/social-icons";

function ChevronIcon() {
  return (
    <span aria-hidden="true" className="text-[#61deff] font-bold text-base">
      ›
    </span>
  );
}

// Every href carries its trailing slash. next.config sets trailingSlash: true,
// so a slash-less link 308s on the way to the same page — and this list is in
// the footer, meaning it was costing a redirect on every page of the site.
//
// "Explore Products" pointed at /explore-products, which is not a route: it
// 404'd from the footer of every page.
const usefulLinks = [
  { label: "Home", href: "/" },
  { label: "Explore Products", href: "/products/" },
  { label: "Top Ranking", href: "/rankings/" },
  { label: "About Us", href: "/about/" },
  { label: "Careers", href: "/careers/" },
  { label: "Contact Us", href: "/contact/" },
  // The supplier portal's door (the owner's choice, 2026-10-21: a footer link and /supplier).
  { label: "Supplier Login", href: "/supplier/login/" },
  { label: "Privacy Policy", href: "/privacy-policy/" },
  { label: "Terms & Conditions", href: "/terms-conditions/" },
];

/**
 * The location pages, split out of Quick Links into their own column.
 *
 * Nothing here is new and no destination changed — these six were the tail of
 * the thirteen-item Quick Links list, which is what made that column run to
 * roughly twice the height of Services beside it. Given a column of their own
 * they also read as what they are: the offices, not site furniture.
 *
 * All nine location pages, which is the whole set in the sitemap. The footer
 * carried six: France was missing because this list predates that page, and
 * Guangzhou and the sourcing-from-China guide had never been added. A location
 * page the footer does not link is reachable only from its siblings' cross-link
 * block, which is the thinnest internal linking on the site — and the footer is
 * the one place every page links from.
 *
 * Ordered offices first, then the two China pages, so the column reads as
 * places before topics. Every href is checked against the live route.
 */
const locationLinks = [
  { label: "Sourcing in Chennai", href: "/sourcing-company-chennai/" },
  { label: "Sourcing in Dubai", href: "/sourcing-company-dubai/" },
  { label: "Sourcing in UK", href: "/sourcing-company-uk/" },
  { label: "Sourcing in Singapore", href: "/sourcing-company-singapore/" },
  { label: "Sourcing in Malaysia", href: "/sourcing-company-malaysia/" },
  { label: "Sourcing in France", href: "/sourcing-company-france/" },
  { label: "China Sourcing", href: "/china-sourcing-company/" },
  { label: "Guangzhou Office", href: "/china-sourcing-office-guangzhou/" },
  { label: "Sourcing from China", href: "/sourcing-from-china/" },
];

const socialLinks = [
  { label: "Manufacturing, Sourcing & Supply", href: "/about/#service-manufacturing", icon: <ChevronIcon /> },
  { label: "Global Shipping Network", href: "/about/#service-global-shipping", icon: <ChevronIcon /> },
  { label: "Door-to-Door Freight Solutions", href: "/about/#service-door-to-door", icon: <ChevronIcon /> },
  { label: "Air Freight Services", href: "/about/#service-air-freight", icon: <ChevronIcon /> },
  { label: "Non-Vessel Operating Common Carrier", href: "/about/#service-nvocc", icon: <ChevronIcon /> },
  { label: "Global Stocking Solutions", href: "/about/#service-global-stocking", icon: <ChevronIcon /> },
  { label: "Shipping & Freight Forwarding", href: "/shipping/", icon: <ChevronIcon /> },
];

/**
 * `phone`: shown on a phone (below 768px) too. Only the homepage and About Us pass it (the owner,
 * 2026-10-13: "show footer in home page and about us page only in mobile view"); every other page ends as an
 * app's screens do, the phone frame's Account tab holding the links (MyAffhanMenu). From 768px up the footer
 * is under every page as before. A prop rather than the path: the cached homepage is regenerated as
 * "/index" (affhan.com, 2026-10-13: its footer came out hidden, lib/phoneChrome.ts sitePath), and a class
 * the server got wrong stays wrong through hydration.
 */
export function FooterSection({ phone = false }: { phone?: boolean } = {}) {
  const handleNewsletterSubscribe = async () => {
    await new Promise((resolve) => {
      window.setTimeout(resolve, 700);
    });

    return true;
  };

  return (
    <section id="contact" className={`flex w-full lg:snap-start flex-col bg-[#245B6D] ${phone ? "" : "max-md:hidden"}`}>
      <Footer
        logoSrc="/images/logo.png"
        companyName="AFFHAN GROUP"
        description="AFFHAN Group is an import and export sourcing company headquartered in Chennai, India, with offices in China, London, Singapore, Malaysia, France and Dubai."
        usefulLinksTitle="QUICK LINKS"
        usefulLinks={usefulLinks}
        socialTitle="SERVICES"
        socialLinks={socialLinks}
        locationsTitle="OUR LOCATIONS"
        locations={locationLinks}
        contactTitle="AFFHAN INTERNATIONAL PVT LTD"
              contactLines={
                <>
                  <p>
                    No.69/46, Appavoo Tower, West Madha Church Road Near by Harbour
                    Gate No : 3, Royapuram, Chennai - 600 013
                  </p>
                  <p className="mt-4">TAMIL NADU, INDIA</p>
                  {/* Real links, not plain text: click-to-call browser extensions
                      rewrite a plain number into a link before React hydrates,
                      which broke hydration; a number that is already a link is
                      left alone (and can be tapped to call). */}
                  <p className="mt-4">
                    <span className="font-semibold text-[#61deff]">Office:</span>{" "}
                    <a href="tel:+914447432777" className="underline-offset-4 hover:underline">
                      044 - 4743 2777
                    </a>
                  </p>
                  <p className="mt-4">
                    <span className="font-semibold text-[#61deff]">Email:</span>{" "}
                    <a href="mailto:info@affhan.com" className="underline-offset-4 hover:underline">
                      info@affhan.com
                    </a>
                  </p>
                </>
              }
              onSubscribe={handleNewsletterSubscribe}
              className="border-t border-white/10"
              bottomBar={
          <div className="border-t border-white/10 bg-[#19414e]">
            <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-6 py-4 text-xs text-slate-200/80 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-14">
              <p suppressHydrationWarning>Copyright &copy; {new Date().getFullYear()} AFFHAN. All rights reserved.</p>
              <div className="flex items-center gap-4">
                <a
                  href="https://www.facebook.com/affhaninternational"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <FacebookIcon />
                </a>
                <a
                  href="https://www.instagram.com/affhanglobal"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <InstagramIcon />
                </a>
                <a
                  href="https://www.tiktok.com/@affhan_global"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <TiktokIcon />
                </a>
                <a
                  href="https://www.youtube.com/@affhan_global"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <YouTubeIcon />
                </a>
                <a
                  href="https://www.linkedin.com/company/affhanglobal/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <LinkedinIcon />
                </a>
                <a
                  href="https://x.com/affhan_shipping"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Twitter/X"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#176579] shadow-md ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-0.5 hover:scale-110 hover:bg-[#27a8c4] hover:text-white hover:shadow-lg"
                >
                  <TwitterXIcon />
                </a>
              </div>
            </div>
          </div>
              }
            />
    </section>
  );
}
