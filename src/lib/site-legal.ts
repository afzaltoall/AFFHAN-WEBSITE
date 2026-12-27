/**
 * The website's and the app's own Privacy Policy and Terms & Conditions, as data in one place (2026-12-03). The pages
 * draw them (src/app/privacy-policy, src/app/terms-conditions, through components/legal/LegalDocumentPage.tsx), and the
 * app reads the same text from /api/mobile/legal/<doc>/ and draws it natively, so the website and the app can never say
 * different things. The Free China Business Trip has its own documents (lib/trip-legal.ts).
 *
 * Written 2026-11-08 to what the site and the app really collect and do (the owner: "update the terms and conditions
 * and privacy policy perfectly what we do what we done"; "nama ena vanguroma adha matu dhan podurom", only what we
 * take). Change a form, a cookie, a provider, an email or what the app keeps on the phone, and change this with it: its
 * `updated`, and sitemap.ts's UPDATED.legal.
 *
 * `only: "web"` marks what concerns the website alone and is left out of the app's copy (forApp): the Free China
 * Business Trip, which the owner wants nowhere in the app, and the trip's cookie and settings.
 */

/** A list item, or one that only the website shows. */
export type LegalItem = string | { text: string; only: "web" };

/** One piece of a section: a paragraph (optionally ending in a link), a list, or a small heading. */
export type LegalBlock =
  | { p: string; link?: { text: string; href: string }; after?: string; only?: "web" }
  | { list: LegalItem[]; only?: "web" }
  | { h: string; only?: "web" };

export interface LegalSection {
  id: string;
  title: string;
  /** The line under the section's title. */
  description: string;
  content: LegalBlock[];
  /** A link of its own under the section ("Read Privacy Policy"). */
  action?: { text: string; href: string };
}

export interface LegalDocument {
  slug: "privacy" | "terms";
  title: string;
  /** Its page on the website. */
  path: string;
  /** "3 December 2026": shown as "Last updated …". */
  updated: string;
  /** The line under the title. */
  lead: string;
  sections: LegalSection[];
}

/** Where customers delete their own account on the website (src/app/delete-account): the link Google Play asks for. */
export const DELETE_ACCOUNT_PATH = "/delete-account/";

/**
 * The registered office, as the company writes it everywhere else: the footer, the Contact page, the app's Help &
 * Contact, the trip's documents and the winners' letter. These pages had used the Google listing's spelling
 * ("Appavoo Tower West, 69/46, 3, S Madha Church Street"), which lib/brand.ts keeps for the listing's own markup.
 */
export const LEGAL_ADDRESS =
  "AFFHAN INTERNATIONAL PVT LTD, No. 69/46, Appavoo Tower, West Madha Church Road, near Harbour Gate No. 3, Royapuram, Chennai 600 013, Tamil Nadu, India";

const CONTACT_LINE = `email info@affhan.com, call +91 90920 09044, or write to ${LEGAL_ADDRESS}.`;

export const PRIVACY_POLICY: LegalDocument = {
  slug: "privacy",
  title: "Privacy Policy",
  path: "/privacy-policy/",
  updated: "27 December 2026",
  lead: "Learn about how we collect, use, and protect your personal information",
  sections: [
    {
      id: "who-we-are",
      title: "Who We Are",
      description: "The company behind affhan.com and the AFFHAN app.",
      content: [
        { p: "AFFHAN INTERNATIONAL PVT LTD (\"AFFHAN\", \"we\") runs affhan.com and the AFFHAN app. We source products from China for businesses and arrange their shipping and customs clearance." },
        { p: "This policy explains what we collect when you use the website or the app, why, who sees it and how long we keep it." },
        { p: "The Free China Business Trip has its own ", link: { text: "Privacy Policy", href: "/free-china-trip/privacy/" }, after: ".", only: "web" },
      ],
    },
    {
      id: "info-collect",
      title: "Information We Collect",
      description: "Only what each form or feature asks you for.",
      content: [
        { p: "We collect only what you give us through these forms and features:" },
        { h: "Your account" },
        {
          list: [
            "Your name, email address, mobile number and a password. We keep only a scrambled (hashed) form of the password, never the password itself.",
            "If you sign in with Google: your name, email address, profile picture and Google account ID, as Google shares them with us, and then your mobile number.",
            "Your mobile number is used only to contact you, and a number can belong to only one account.",
            "In the app, if you add them: your company name and address.",
          ],
        },
        { h: "Quote requests" },
        { list: ["The product and quantity you ask about, your name, email address, phone number and country, and, if you add them, your company name and your message."] },
        { h: "Shipping quote requests" },
        { list: ["Your name, phone number, email address and country, and the shipment's details: what you are shipping, the shipping mode and terms, the ports, the volume, the number of cartons, the weight and any notes."] },
        { h: "Contact form" },
        { list: ["Your name, email address, phone number and country, your company name if you add it, and your message."] },
        { h: "Saved and recently viewed products" },
        { list: ["If you are signed in, the products you save and the products you open, so that you can find them again in your account, and, if you allow notifications in the app, so that we can suggest products like them."] },
        { h: "Notifications in the app" },
        { list: ["If you allow notifications, the address that Google's Firebase Cloud Messaging gives your phone for them, linked to your sign-in on that phone."] },
        { h: "Notifications in your browser", only: "web" },
        {
          list: [
            "If you allow notifications on affhan.com, the address that your browser's push service gives your browser for them, and the keys that let only your browser read them, linked to your sign-in in that browser.",
          ],
          only: "web",
        },
        { h: "Photo search" },
        { list: ["The photo you search with. It is sent to Google's Gemini service to name the product in it, and then used to search our catalogue. We do not keep the photo."] },
        { h: "Supplier Centre" },
        {
          list: [
            "When you register: your name, email address, mobile number and a password (kept only in hashed form). With your first application: your company name, WeChat ID and address.",
            "Each application: the product, the minimum order quantity, the details you write and up to five photos. The photos are stored with our product images and can be opened by anyone who has their link, so please add only product photos.",
          ],
        },
      ],
    },
    {
      id: "info-use",
      title: "How We Use Your Information",
      description: "To answer you, and to run the services you use.",
      content: [
        {
          list: [
            "To reply to your requests by phone, WhatsApp or email, find suppliers, prepare quotations and arrange shipping.",
            "To run your account: signing you in, and showing your requests, their status and your saved products.",
            "In the app, if you allow notifications: to tell you when our team updates one of your requests, and to suggest products: like the ones you have looked at, saved or asked about, from their categories, popular with other customers, or from categories you have not looked at yet.",
            { text: "On the website, if you allow notifications in your browser: to tell you when our team updates one of your requests.", only: "web" },
            "To review supplier applications and to find suppliers for our customers' requests.",
            "To send the emails described below.",
            "To keep the website and the app secure and to stop misuse.",
            "To meet our legal and accounting obligations.",
          ],
        },
        { p: "We do not show other companies' advertising, and we do not sell your information." },
      ],
    },
    {
      id: "who-sees",
      title: "Who Sees Your Information",
      description: "Our team, the partners who complete your order, and the services that run the website and the app.",
      content: [
        { h: "Our team" },
        { p: "Your requests are read by our office team. Our sales team sees what you asked for, and sees your contact details once a salesperson takes your request to reply to you. Supplier applications are seen by our office team." },
        { h: "Suppliers and shipping partners" },
        { p: "To source and ship your order, we share what you need (the product, quantity and specifications) with suppliers, and the shipment's details with freight and customs partners. We share your name or contact details with them only when it is needed to complete your order or shipment." },
        { h: "Cargo tracking" },
        { p: "Anyone who has a consignment number can see its progress on our tracking page: its stage, its expected departure and arrival dates and its updates. They never see the customer's name or other details." },
        { h: "Services that run the website and the app" },
        {
          list: [
            "Vercel hosts the website and the service the app connects to (United States).",
            "Neon runs our database (United States).",
            "Amazon Web Services stores our files and product images (Mumbai, India).",
            "Brevo sends our emails.",
            "Cloudflare checks that the website's sign-in and contact forms are used by people, not automated programs.",
            "Upstash counts requests from each connection, to stop misuse. It also holds an update on your request until it is emailed, usually about a minute, so that updates close together reach you in one email, and keeps the last status and reply emailed about each Supplier Centre application, so that the same email is never sent twice.",
            "Google provides Google sign-in, delivers the app's notifications (Firebase Cloud Messaging), and reads the photos used in photo search.",
            {
              text: "Your browser's own push service delivers the website's notifications: Google's for Chrome, Microsoft's for Edge, Mozilla's for Firefox and Apple's for Safari. They are encrypted so that only your browser can read them.",
              only: "web",
            },
          ],
        },
        { p: "We do not sell or rent your information. We share it with authorities only when the law requires us to." },
      ],
    },
    {
      id: "emails",
      title: "Emails and Notifications We Send",
      description: "The only emails and notifications we send, and what happens when an email can't be delivered.",
      content: [
        { p: "We do not send newsletters or promotional email. affhan.com sends only these emails:" },
        {
          list: [
            "Updates on your requests: when our team checks, confirms or closes a quote request you sent while signed in, or writes to you about it, an email to the email address on your account, saying what My Inquiries now says. Updates made within a minute of each other come together in one email.",
            "Password reset: a six-digit code to the email address on your account. It expires after 5 minutes and works once. If your account signs in with Google and has no password, we send a short note saying so instead. If you didn't ask for a reset, you can ignore either email.",
            "Supplier Centre: a six-digit code to confirm your email address when you register, password reset codes, and an email when we change the status of your application or reply to it.",
          ],
        },
        { p: "These emails come from noreply@mail.affhan.com and are sent through Brevo. Brevo may record anonymously whether an email was opened or a link was clicked. This is not linked to you or your account. If an email to your address bounces permanently, or you mark one of ours as spam, we stop emailing that address. You can reply to any of our emails; replies go to info@affhan.com." },
        { h: "Notifications in the app" },
        { p: "If you allow notifications, the app tells you when our team checks, confirms or closes one of your requests, or writes to you about it." },
        { p: "It also suggests products, at most three a day: some like the products you have opened, saved or asked about in your account, some from their categories, some that customers are opening and asking about most these days (counted together, never who), and some from categories you have not looked at yet; until you have opened, saved or asked about any, only popular ones. A suggestion shows the product's picture and name, never a price, and opens the product in the app. What you type in the search box is not used: it stays on your phone." },
        { p: "You can turn off product suggestions on their own (in the app, Settings, then Product suggestions), and keep the request updates, or turn off all notifications in your phone's settings." },
        { h: "Notifications in your browser", only: "web" },
        {
          p: "When you send a request while signed in, your browser asks whether affhan.com may send you notifications. If you allow them, your browser tells you when our team checks, confirms or closes one of your requests, or writes to you about it, and pressing one opens My Inquiries. They are only about your requests, never products or offers. To stop them, block notifications for affhan.com in your browser's settings.",
          only: "web",
        },
      ],
    },
    {
      id: "cookies",
      title: "Cookies and Storage on Your Device",
      description: "Only what the website and the app need to work. No advertising or analytics.",
      content: [
        { p: "We do not use advertising or analytics cookies or tools, and we do not track you on other websites or apps." },
        { h: "Cookies" },
        {
          list: [
            "If you sign in on the website, a cookie keeps you signed in for up to 30 days. The Supplier Centre has its own sign-in cookie, which also lasts up to 30 days.",
            { text: "If you apply for the Free China Business Trip, a cookie remembers, for up to one year, which application this browser sent.", only: "web" },
          ],
        },
        { h: "Stored in your browser" },
        {
          list: [
            "Your account's name, email address, phone number and picture, so that pages show you are signed in straight away. They are cleared when you sign out.",
            "Your recent searches, so that the search box can suggest them again. They stay on your device.",
            { text: "Small settings, such as whether the Free China Business Trip film plays sound, and whether you turned off the snow on the homepage.", only: "web" },
            {
              text: "If you allow notifications, a small script (a service worker) that shows them, and your browser's subscription for them. Blocking notifications for affhan.com in your browser removes the subscription.",
              only: "web",
            },
          ],
        },
        { h: "Stored on your phone by the AFFHAN app" },
        {
          list: [
            "Your sign-in, encrypted in your phone's secure storage, so that you stay signed in. If you add accounts with Switch account, each one's sign-in is kept too, until you sign out of it. A sign-in stops working after 30 days.",
            "Your recent searches, so that the search box can suggest them again. They stay on your phone, and you can clear them on the search screen.",
            "The products you add to your cart, with the quantity, options and note you choose for each, until you send or remove them. The cart stays on your phone, whichever account is signed in, and reaches us only as the quote requests you send from it.",
            "Pictures of the products you look at, kept for a while so that pages open faster.",
            "If you allow notifications, the notification address that Firebase gives your phone.",
            "Signing out removes that account's sign-in from your phone, and uninstalling the app removes everything it stored.",
          ],
        },
      ],
    },
    {
      id: "data-security",
      title: "Data Security",
      description: "How we protect your information.",
      content: [
        { p: "The website and the app use encrypted (HTTPS) connections. Passwords are kept only in hashed form. Repeated wrong passwords lock sign-in for a while, and Cloudflare's security check protects the website's sign-in and contact forms. The app keeps your sign-in encrypted on your phone. Only our team can see your requests, and each member signs in with their own account." },
        { p: "No system is completely secure, but we take reasonable steps to protect your information." },
      ],
    },
    {
      id: "retention",
      title: "How Long We Keep Information",
      description: "As long as we need it, and no longer.",
      content: [
        {
          list: [
            "Your account: until you delete it, or ask us to delete it.",
            "Quote requests, shipping requests, messages and supplier applications: as long as we need them for our business, accounting and legal records, including after the account that sent them is deleted.",
            "Sign-in sessions end after 30 days; password reset codes expire after 5 minutes.",
            "A phone's notification address: until you sign out of the app on it, turn its notifications off, or delete your account.",
            {
              text: "A browser's notification address: until you sign out of the website in that browser or delete your account, or until the browser's push service says it is no longer in use, as it does once you block notifications for affhan.com in that browser.",
              only: "web",
            },
            "A record of the product suggestions sent to you: 180 days, so that the same product is not suggested twice.",
            "An address that bounced or marked our email as spam is kept, so that we do not email it again.",
            "Photos used in photo search are not kept.",
          ],
        },
      ],
    },
    {
      id: "rights",
      title: "Your Choices and Rights",
      description: "Seeing, correcting and deleting your information.",
      content: [
        { p: "You can change your details in your account at any time: your name and mobile number on the website or in the app, and your company and address in the app." },
        { h: "Deleting your account" },
        {
          p: "You can delete your account yourself, at any time. In the app, open My AFFHAN, then Settings, then Delete account. On the website, sign in and go to ",
          link: { text: "affhan.com/delete-account", href: DELETE_ACCOUNT_PATH },
          after: ". The account is deleted at once, and this can't be undone.",
        },
        { p: "Deleting your account deletes:" },
        {
          list: [
            "your account: your name, email address, mobile number, password, company and address, and its link to your Google account;",
            "your saved and recently viewed products; and",
            "your sign-ins on every device, the notification addresses of your phones and browsers, and the record of product suggestions sent to you.",
          ],
        },
        { p: "Quote requests and shipping requests you have already sent are kept as our business records, with the details you gave in them, but they are no longer linked to an account. To have them deleted as well, email info@affhan.com." },
        { p: "Applications for the Free China Business Trip are kept under the trip's own Privacy Policy.", only: "web" },
        { h: "Your other rights" },
        { p: "To see, correct or delete any other information we hold about you, email info@affhan.com from the address on your account. We may ask you to confirm who you are, and we will reply within 30 days." },
        { p: "Suppliers can withdraw an open application at any time in the Supplier Centre. To delete a Supplier Centre account, email info@affhan.com." },
      ],
    },
    {
      id: "children",
      title: "Children",
      description: "AFFHAN is for businesses.",
      content: [{ p: "affhan.com and the AFFHAN app are meant for businesses, not for anyone under 18. We do not knowingly collect information from children." }],
    },
    {
      id: "changes",
      title: "Changes to This Policy",
      description: "How you will know when this policy changes.",
      content: [{ p: "When we change this policy, we update the date at the top of this page. If a change affects how we use your information, we will say so on the website." }],
    },
    {
      id: "contact-us",
      title: "Contact Us",
      description: "Questions, requests and complaints about your information.",
      content: [{ p: `For any question, request or complaint about this Privacy Policy or your information, ${CONTACT_LINE}` }],
      action: { text: "Visit Contact Page", href: "/contact/" },
    },
  ],
};

export const TERMS: LegalDocument = {
  slug: "terms",
  title: "Terms & Conditions",
  path: "/terms-conditions/",
  updated: "3 December 2026",
  lead: "Please read these terms and conditions carefully before using our service",
  sections: [
    {
      id: "acceptance",
      title: "About These Terms",
      description: "Who we are, and what these terms cover.",
      content: [
        { p: "These terms apply to affhan.com and the AFFHAN app, run by AFFHAN INTERNATIONAL PVT LTD of Chennai, India (\"AFFHAN\", \"we\"). By using the website or the app, you agree to these terms. If you do not agree, please do not use them." },
        { p: "The Free China Business Trip has its own ", link: { text: "Terms & Conditions", href: "/free-china-trip/terms/" }, after: ".", only: "web" },
      ],
    },
    {
      id: "what-we-do",
      title: "What We Do",
      description: "A sourcing service, not a shop.",
      content: [
        { p: "AFFHAN sources products from China for businesses, and arranges their quality checks, shipping and customs clearance." },
        { p: "The products on the website and in the app show what we can source. They are not our stock: their names, photos and descriptions come from suppliers and are for reference only. We do not show prices, and nothing is sold or paid for on the website or in the app." },
      ],
    },
    {
      id: "quotes",
      title: "Quote Requests",
      description: "A request is not an order.",
      content: [
        { p: "A quote request tells us what you need. It is not an order, and it does not commit you or us to anything." },
        { p: "We reply with a quotation. An order exists only when you accept our written quotation, which sets out the product, specifications, quantity, price, delivery terms and timeline. That quotation, and any agreement made with it, governs the order." },
        { p: "Please give accurate details, so that we can answer you properly." },
      ],
    },
    {
      id: "account",
      title: "Your Account",
      description: "Keeping your account accurate and secure.",
      content: [
        {
          list: [
            "Give accurate information and keep it up to date.",
            "Keep your password private. You are responsible for what is done with your account.",
            "A mobile number can belong to only one account.",
            "We may suspend or close an account that is used to misuse the website or the app.",
            "You can delete your account at any time, in the app (My AFFHAN, then Settings) or at affhan.com/delete-account. Our Privacy Policy sets out what deleting it removes.",
          ],
        },
      ],
    },
    {
      id: "photo-search",
      title: "Photo Search",
      description: "Finding products from a photo.",
      content: [
        { p: "Photo search suggests products that look like the one in your photo. Its results are suggestions, not a guaranteed match. Upload only photos you are allowed to use, and avoid photos of people or of personal documents." },
      ],
    },
    {
      id: "cargo",
      title: "Cargo Tracking",
      description: "What the tracking page shows, and what it doesn't promise.",
      content: [
        { p: "Our tracking page shows a consignment's progress by its number. Departure and arrival dates are estimates, and may change with carriers, ports and customs. Before relying on a date, please confirm it with our team." },
        { p: "Anyone who has a consignment number can see its progress, so please keep your number private." },
      ],
    },
    {
      id: "suppliers",
      title: "Supplier Centre",
      description: "For suppliers who apply with their products.",
      content: [
        {
          list: [
            "Give accurate details about your company and your products.",
            "Apply only with products you can supply, and with photos you own or are allowed to use.",
            "An application does not create a contract, and does not guarantee that we will accept it or place an order. We decide on each application at our discretion.",
            "We may contact you about your applications, and use them to find suppliers for our customers' requests.",
            "You can withdraw an application while it is open.",
            "Photos you add are stored with our product images and can be opened by anyone who has their link, so please add only product photos.",
          ],
        },
      ],
    },
    {
      id: "acceptable-use",
      title: "Acceptable Use",
      description: "What you may not do on the website or in the app.",
      content: [
        { p: "Please do not:" },
        {
          list: [
            "use the website or the app for anything unlawful;",
            "send false or misleading requests or applications;",
            "copy the catalogue, or collect information from the website or the app with automated tools;",
            "try to get around our security, sign-in limits or checks, or interfere with how the website or the app works; or",
            "pretend to be someone else.",
          ],
        },
        { p: "We may limit or block access that breaks these rules." },
      ],
    },
    {
      id: "content",
      title: "Content and Trademarks",
      description: "Who owns what you see on the website and in the app.",
      content: [
        { p: "The AFFHAN name and logo, and the design and text of the website and the app, belong to AFFHAN. Product names and images belong to their owners and are shown only to illustrate what can be sourced. Please do not copy our content for commercial use without our permission." },
      ],
    },
    {
      id: "other-services",
      title: "Other Services",
      description: "Services from other companies that the website and the app use.",
      content: [{ p: "Some features use other companies' services, such as Google sign-in. Their own terms apply when you use them." }],
    },
    {
      id: "disclaimer",
      title: "Disclaimer",
      description: "The limits of what the website and the app promise.",
      content: [
        { p: "We work to keep the website and the app accurate, but their information is provided as it is. Product details come from suppliers and may change, and we do not guarantee that the website or the app will always be available or free of errors." },
      ],
    },
    {
      id: "limitations",
      title: "Limitation of Liability",
      description: "Our responsibility for the use of the website and the app.",
      content: [
        { p: "To the extent the law allows, AFFHAN is not liable for any indirect or consequential loss arising from the use of the website or the app. Our responsibility for an order is set out in the quotation or agreement for that order." },
      ],
    },
    {
      id: "changes",
      title: "Changes to These Terms",
      description: "How you will know when these terms change.",
      content: [{ p: "We may update these terms. The date at the top of this page shows when they last changed. Using the website or the app after a change means you accept the new terms." }],
    },
    {
      id: "law",
      title: "Governing Law",
      description: "The law and courts that apply.",
      content: [{ p: "These terms are governed by the laws of India. Disputes arising from them are subject to the jurisdiction of the courts in Chennai, Tamil Nadu." }],
    },
    {
      id: "privacy",
      title: "Privacy Policy",
      description: "How we collect and use your information.",
      content: [{ p: "Our Privacy Policy explains what information we collect, why, who sees it and how long we keep it." }],
      action: { text: "Read Privacy Policy", href: "/privacy-policy/" },
    },
    {
      id: "contact-info",
      title: "Contact Information",
      description: "Questions about these terms.",
      content: [{ p: `If you have any questions about these Terms & Conditions, ${CONTACT_LINE}` }],
      action: { text: "Visit Contact Page", href: "/contact/" },
    },
  ],
};

export const SITE_LEGAL = { privacy: PRIVACY_POLICY, terms: TERMS } as const;

/** The text of a list item, whoever shows it. */
export const itemText = (item: LegalItem) => (typeof item === "string" ? item : item.text);

/** A block as the app reads it: what it is named, rather than which key it happens to have. */
export type AppLegalBlock =
  | { kind: "p"; text: string; link?: { text: string; href: string }; after?: string }
  | { kind: "list"; items: string[] }
  | { kind: "h"; text: string };

export interface AppLegalDocument {
  slug: LegalDocument["slug"];
  title: string;
  /** The website's address of the same document, for "Open on the website". */
  url: string;
  updated: string;
  sections: { id: string; title: string; description: string; blocks: AppLegalBlock[]; action?: { text: string; href: string } }[];
}

/**
 * The app's copy (/api/mobile/legal/<doc>/): every section, without what concerns only the website (`only: "web"`).
 * Links stay site paths ("/privacy-policy/"); the app opens the ones it has screens for itself, the rest on the website.
 */
export function forApp(doc: LegalDocument, site = "https://affhan.com"): AppLegalDocument {
  return {
    slug: doc.slug,
    title: doc.title,
    url: `${site}${doc.path}`,
    updated: doc.updated,
    sections: doc.sections.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      blocks: s.content.flatMap((b): AppLegalBlock[] => {
        if (b.only === "web") return [];
        if ("h" in b) return [{ kind: "h", text: b.h }];
        if ("list" in b) {
          const items = b.list.filter((i) => typeof i === "string" || i.only !== "web").map(itemText);
          return items.length ? [{ kind: "list", items }] : [];
        }
        return [{ kind: "p", text: b.p, ...(b.link ? { link: b.link } : {}), ...(b.after ? { after: b.after } : {}) }];
      }),
      ...(s.action ? { action: s.action } : {}),
    })),
  };
}
