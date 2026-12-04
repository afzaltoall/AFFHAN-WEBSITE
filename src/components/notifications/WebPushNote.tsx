"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { keepSignedUp, signUpFromSubmit, type WebPushState } from "@/lib/web-push-client";

/**
 * On the confirmation after a request is sent (InquiryReceipt): "We'll let you know when our team replies." once this
 * browser is signed up for the customer's notifications, and nothing otherwise. No Turn on or Turn off: the browser's
 * own question is the only switch (the owner, 2026-12-04: "users ku on off kata venda ... just browser la katatum allow
 * avalodha"; "turn off la kudutha summa summa off on panitu erupanga").
 *
 * The press of Submit Inquiry asked, or signed the browser up again where it had allowed affhan.com before
 * (signUpOnSubmit); this waits for that, showing nothing meanwhile. A customer who signed in only after pressing Submit
 * was not asked (the sign-in came first); where the browser allowed affhan.com before, it is signed up here, without a
 * question. Under the receipt's buttons, so appearing a moment later moves nothing the customer might be about to press.
 */
export function WebPushNote() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const fromSubmit = signUpFromSubmit();
      // Signed in only after Submit (the sign-in came first): where the browser allowed affhan.com before.
      const state = fromSubmit ? await fromSubmit.catch((): WebPushState => "off") : await keepSignedUp();
      if (live && state === "on") setOn(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  return (
    <div aria-live="polite">
      {on && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#336888]/10 text-[#336888]">
            <BellRing size={17} aria-hidden="true" />
          </span>
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-slate-600">
            {"We'll let you know when our team replies."}
          </p>
        </div>
      )}
    </div>
  );
}
