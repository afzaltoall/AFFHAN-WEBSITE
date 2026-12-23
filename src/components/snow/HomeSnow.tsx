"use client";

/**
 * The homepage's Christmas snow (the owner, 2026-12-23: "homepage la panu first"), and its button.
 *
 * Nothing of it is on the way of the first paint: the engine (snow-engine.ts) is fetched only once the page has
 * loaded and the browser has a quiet moment. It never starts under "reduce motion" or Save-Data, after the season
 * (lib/christmas.ts), or for a visitor who turned it off with the button: that choice is kept in the browser
 * (localStorage "affhan:snow"), as the Privacy Policy says. Leaving the homepage takes it all away at once.
 */
import { useEffect, useRef, useState } from "react";
import { Snowflake } from "lucide-react";
import { CHRISTMAS_SNOW, SNOW_UNTIL } from "@/lib/christmas";
import type { SnowHandle } from "./snow-engine";

const OFF_KEY = "affhan:snow";
const PHONE = "(max-width: 767px)";

function unwelcome(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

function turnedOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "off";
  } catch {
    return false;
  }
}

/** Runs `then` once the page has loaded and the browser is idle; the answer cancels it. */
function whenQuiet(then: () => void): () => void {
  let gone = false;
  let timer = 0;
  let idle = 0;
  const run = () => {
    if (!gone) then();
  };
  const loaded = () => {
    timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: 2500 });
      else timer = window.setTimeout(run, 500);
    }, 400);
  };
  if (document.readyState === "complete") loaded();
  else window.addEventListener("load", loaded, { once: true });
  return () => {
    gone = true;
    window.removeEventListener("load", loaded);
    window.clearTimeout(timer);
    if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
  };
}

export function HomeSnow() {
  // null until the browser has said it may snow here: nothing is drawn on the server or at first paint.
  const [on, setOn] = useState<boolean | null>(null);
  const [phone, setPhone] = useState(false);
  // The button, or the season's end, lets what has settled melt; leaving the page takes it at once.
  const gently = useRef(false);

  useEffect(() => {
    if (!CHRISTMAS_SNOW || Date.now() >= SNOW_UNTIL || unwelcome()) return;
    const media = window.matchMedia(PHONE);
    const follow = () => setPhone(media.matches);
    follow();
    setOn(!turnedOff());
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);

  useEffect(() => {
    if (!on) return;
    let handle: SnowHandle | null = null;
    let gone = false;
    const cancel = whenQuiet(() => {
      import("./snow-engine")
        .then(({ startSnow }) => {
          if (!gone) handle = startSnow({ phone });
        })
        .catch(() => {});
    });
    // Should the season end while the page is open.
    const left = SNOW_UNTIL - Date.now();
    const end =
      left < 2 ** 31 - 1
        ? window.setTimeout(() => {
            gently.current = true;
            setOn(null);
          }, Math.max(0, left))
        : 0;
    return () => {
      gone = true;
      cancel();
      window.clearTimeout(end);
      if (gently.current) handle?.stop();
      else handle?.destroy();
      gently.current = false;
    };
  }, [on, phone]);

  if (on === null) return null;

  const toggle = () => {
    const next = !on;
    try {
      if (next) localStorage.removeItem(OFF_KEY);
      else localStorage.setItem(OFF_KEY, "off");
    } catch {
      // Private windows that refuse storage: the choice lasts this visit.
    }
    gently.current = !next;
    setOn(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label="Snow"
      className="group fixed bottom-5 left-5 z-[46] grid size-10 place-items-center rounded-full bg-white/90 shadow-[0_2px_10px_rgba(16,42,67,0.14)] ring-1 ring-slate-200/80 backdrop-blur-sm transition-colors hover:bg-white max-md:bottom-[calc(var(--phone-bottom,3.5rem)+0.75rem)] max-md:left-3 max-md:size-9"
    >
      <Snowflake
        aria-hidden
        size={18}
        strokeWidth={2}
        className={`transition-colors ${on ? "text-brand-dark" : "text-slate-400"}`}
      />
      {!on && (
        <span aria-hidden className="pointer-events-none absolute h-[1.5px] w-5 -rotate-45 rounded-full bg-slate-400" />
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute left-full ml-2 whitespace-nowrap rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 max-md:hidden"
      >
        {on ? "Stop the snow" : "Let it snow"}
      </span>
    </button>
  );
}
