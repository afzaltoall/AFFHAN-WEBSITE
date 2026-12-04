"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { turnOffWebPush, turnOnWebPush, webPushKey, webPushState, webPushSupported, type WebPushState } from "@/lib/web-push-client";

/**
 * The website's notifications for a signed-in customer (the owner, 2026-12-04: "website panidu perfect taa"):
 *   - "receipt", on the confirmation after a request is sent (InquiryReceipt): the offer to turn them on, in the app's
 *     own words ("Get a notification when our team replies."), and what happened once pressed. Not shown to a browser
 *     already signed up, nor to one that said no before: the confirmation is no place to nag.
 *   - "account", on My Inquiries: where this browser stands, to turn them on or off.
 * Nothing shows where a browser can't have them, or while the website has no key; the customer hears by email anyway.
 * Under the receipt's buttons, so appearing a moment later moves nothing the customer might be about to press.
 */
export function WebPushOffer({ variant }: { variant: "receipt" | "account" }) {
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<WebPushState | "loading">("loading");
  /** What the customer did here: the receipt answers a press, and otherwise stays out of the way. */
  const [pressed, setPressed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!webPushSupported()) {
      setState("unsupported");
      return;
    }
    let live = true;
    void (async () => {
      const found = await webPushKey();
      const now = await webPushState(found);
      if (!live) return;
      setKey(found);
      setState(now);
    })();
    return () => {
      live = false;
    };
  }, []);

  const turnOn = () => {
    if (!key || busy) return;
    setBusy(true);
    setFailed(false);
    setPressed(true);
    // Straight from the press: the browser's question comes first (turnOnWebPush awaits nothing before it).
    turnOnWebPush(key)
      .then(setState, () => setFailed(true))
      .finally(() => setBusy(false));
  };

  const turnOff = () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setPressed(true);
    turnOffWebPush()
      .then(setState)
      .finally(() => setBusy(false));
  };

  if (state === "loading" || state === "unsupported") return null;
  if (variant === "receipt" && !pressed && state !== "off") return null;

  const words =
    state === "on"
      ? variant === "receipt"
        ? "Notifications are on. We'll let you know when our team replies."
        : "Notifications are on in this browser."
      : state === "blocked"
        ? "Notifications are blocked for affhan.com. You can allow them in your browser's settings."
        : failed
          ? "Couldn't turn on notifications. Try again."
          : variant === "receipt"
            ? "Get a notification when our team replies."
            : "Get a notification in this browser when our team replies to a request.";
  const Icon = state === "on" ? BellRing : state === "blocked" ? BellOff : Bell;

  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 ${
        variant === "receipt" ? "mt-4" : "shadow-sm"
      }`}
    >
      {/* Not on a phone's width: there, the words need its room, or they ran to three lines beside the button. */}
      <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#336888]/10 text-[#336888] sm:flex">
        <Icon size={17} aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-slate-600" aria-live="polite">
        {words}
      </p>
      {state === "off" ? (
        <button
          type="button"
          onClick={turnOn}
          disabled={busy}
          className="shrink-0 rounded-xl bg-[#336888] px-3.5 py-2 text-[13px] font-bold text-white transition-colors hover:bg-[#27506a] disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Turning on…" : failed ? "Try again" : "Turn on"}
        </button>
      ) : state === "on" && variant === "account" ? (
        <button
          type="button"
          onClick={turnOff}
          disabled={busy}
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-bold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Turning off…" : "Turn off"}
        </button>
      ) : null}
    </div>
  );
}
