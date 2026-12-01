"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { DISPLAY, EYEBROW } from "@/components/CinematicExperience/parts";
import { GoldDust } from "@/components/CinematicExperience/GoldDust";
import type { TripWinners } from "@/lib/lucky-draw-shared";
import { Celebration } from "./Celebration";
import { TRIP_CLOSED, TRIP_WINNERS } from "./content";
import "@/components/CinematicExperience/cinematic.css";
import "./trip-winners.css";

/** A moment of the page's opening, in seconds from its first paint (trip-winners.css reads it as --d). */
const at = (s: number) => ({ ["--d" as string]: `${s}s` }) as CSSProperties;

/** When each ticket comes down: the first as the words above have settled, the rest one after another. */
const TICKET_AT = 1.05;
const TICKET_STEP = 0.24;

/**
 * What every page of the Free China Business Trip shows once the winners are drawn (the owner, 2026-12-01, the morning
 * of the draw: "the 5 winners are selected now list their names in page now free china trip page congratulation to the
 * winners animative perfection"). The door (proxy.ts) still sends every trip page here; the page itself
 * (free-china-trip/closed/page.tsx) shows this in place of the countdown as soon as a live seat is held.
 *
 * As the TV showed them this morning: each winner a ticket of the pass's black lacquer and gold, their seat on its stub,
 * their name in the trip's Bodoni, their city and country, and their Trip ID (Privacy Policy section 12 says the page
 * lists them). Over them "Congratulations", written in gold; around them the evening of the draw: two stage lights
 * sweeping, the trip's gold dust, confetti thrown up from both sides and fireworks (Celebration). The tickets come down
 * one after another, each lit as it lands, a glint running over them in turn from then on. A seat whose winner can't
 * take part, not drawn again yet, says so. Under them the one line of what happens next, the thank-you to everyone who
 * applied, and the Terms and Privacy Policy.
 *
 * Everything is CSS, so it runs from the first paint without waiting for the script; the confetti and fireworks come
 * with the script. Under reduced motion it is all simply there.
 */
export function TripWinnersExperience({ winners }: { winners: TripWinners }) {
  const { seats, drawnOn } = winners;
  return (
    <div className="twn">
      <div aria-hidden className="twn-ground">
        <span className="twn-beam twn-beam-l" />
        <span className="twn-beam twn-beam-r" />
        <GoldDust className="absolute inset-0 h-full w-full" density={0.5} />
        <span className="cx-grain absolute inset-0" />
      </div>
      <Celebration />

      <section className="twn-col" aria-labelledby="twn-title">
        <p className={`${EYEBROW} twn-eyebrow twn-in`} style={at(0.1)}>
          {TRIP_WINNERS.eyebrow}
        </p>
        <h1 id="twn-title" className="twn-title">
          <span className={`${DISPLAY} twn-congrats`}>{TRIP_WINNERS.title}</span>{" "}
          <span className={`${DISPLAY} twn-to twn-in`} style={at(0.62)}>
            {TRIP_WINNERS.to}
          </span>
        </h1>
        <p className="twn-drawn twn-in" style={at(0.8)}>
          {TRIP_WINNERS.drawn(drawnOn)}
        </p>

        <ol className="twn-list" aria-label={TRIP_WINNERS.list}>
          {seats.map((w, i) => (
            <li key={i} className="twn-ticket" data-open={w ? undefined : ""} style={at(TICKET_AT + i * TICKET_STEP)}>
              <span aria-hidden className="twn-sheen" />
              <p className="twn-stub">
                <span>{TRIP_WINNERS.seat}</span> <b className={DISPLAY}>{i + 1}</b>
              </p>
              {w ? (
                <div className="twn-who">
                  <p className={`${DISPLAY} twn-name`}>{w.name}</p>
                  <p className="twn-meta">
                    <span className="twn-place">{[w.city, w.country].filter(Boolean).join(", ")}</span>{" "}
                    <span className="twn-id">{w.tripId}</span>
                  </p>
                </div>
              ) : (
                <div className="twn-who">
                  <p className="twn-open">{TRIP_WINNERS.open}</p>
                </div>
              )}
            </li>
          ))}
        </ol>

        <span aria-hidden className="twn-rule twn-in" style={at(TICKET_AT + seats.length * TICKET_STEP + 0.2)} />
        <p className="twn-next twn-in" style={at(TICKET_AT + seats.length * TICKET_STEP + 0.3)}>
          {TRIP_WINNERS.next}
        </p>
        <p className="twn-closed twn-in" style={at(TICKET_AT + seats.length * TICKET_STEP + 0.38)}>
          {TRIP_CLOSED.closed}
        </p>
        <nav aria-label="Free China Business Trip" className="twn-links twn-in" style={at(TICKET_AT + seats.length * TICKET_STEP + 0.46)}>
          {TRIP_CLOSED.links.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
        </nav>
      </section>
    </div>
  );
}
