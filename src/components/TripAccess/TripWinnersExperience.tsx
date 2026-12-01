"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { DISPLAY, EYEBROW } from "@/components/CinematicExperience/parts";
import { GoldDust } from "@/components/CinematicExperience/GoldDust";
import type { TripWinners } from "@/lib/lucky-draw-shared";
import { Celebration } from "./Celebration";
import { TRIP_CLOSED, TRIP_WINNERS } from "./content";
import { OPENING, dealAt, flipAt } from "./winners-opening";
import "@/components/CinematicExperience/cinematic.css";
import "./trip-winners.css";

/** A moment of the page's opening, in seconds from its first paint (trip-winners.css reads it as --d). */
const at = (s: number) => ({ ["--d" as string]: `${s}s` }) as CSSProperties;

/** A name longer than this is set a size smaller on a computer's upright tickets, so it takes two lines, not three. */
const LONG_NAME = 22;

/** Ticket `i`'s moments: rising into the deck, dealt to its seat, turned face up (winners-opening.ts). */
const ticketTimes = (i: number) =>
  ({
    ["--i" as string]: i,
    ["--deck" as string]: `${OPENING.deck}s`,
    ["--deal" as string]: `${dealAt(i)}s`,
    ["--flip" as string]: `${flipAt(i)}s`,
  }) as CSSProperties;

/**
 * What every page of the Free China Business Trip shows once the winners are drawn (the owner, 2026-12-01, the morning
 * of the draw: "the 5 winners are selected now list their names in page now free china trip page congratulation to the
 * winners animative perfection"; then, over the first version on their laptop: "ticket maari katuvom straight line
 * opening maari iruku oru animative opening potu panidu screen fit erukanum screen vitu veliya poga koodadhu"). The
 * door (proxy.ts) still sends every trip page here; the page (free-china-trip/closed/page.tsx) shows this in place of
 * the countdown as soon as a live seat is held.
 *
 * As the TV showed them: each winner a ticket of the pass's black lacquer and gold, their seat on its stub, their name in
 * the trip's Bodoni, their city and country, and their Trip ID (Privacy Policy section 12 says the page lists them).
 * Over them "Congratulations", written in gold. The opening (winners-opening.ts): the five rise face down, their gold
 * backs with AFFHAN on them, into a deck in the middle; they are dealt to their seats, seat 1 first; they turn face up
 * one after another, each lit as it lands with a burst of light behind it; then confetti from both corners and, on a
 * computer, fireworks at the sides (Celebration). From then on a glint runs over the tickets in turn.
 *
 * It fits the screen (trip-winners.css): on a computer the five stand side by side, as the TV's five seats, everything
 * sized from the screen under the bar; on a phone one under another, as small as they stay readable. Everything is CSS,
 * so it runs from the first paint; under reduced motion it is simply there, face up.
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
      <Celebration seats={seats.map((w) => !!w)} />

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
            <li key={i} className="twn-seat" data-open={w ? undefined : ""} style={ticketTimes(i)}>
              <div className="twn-card">
                {/* Its back, face down in the deck: gold, AFFHAN on it, as the TV's wall rests. */}
                <div aria-hidden className="twn-back">
                  <span className={DISPLAY}>AFFHAN</span>
                </div>
                <div className="twn-face">
                  <span aria-hidden className="twn-sheen" />
                  <p className="twn-stub">
                    <span>{TRIP_WINNERS.seat}</span> <b className={DISPLAY}>{i + 1}</b>
                  </p>
                  {w ? (
                    <div className="twn-who">
                      <p className={`${DISPLAY} twn-name`} data-long={w.name.length > LONG_NAME ? "" : undefined}>
                        {w.name}
                      </p>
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
                </div>
              </div>
            </li>
          ))}
        </ol>

        <div className="twn-end twn-in" style={at(OPENING.end)}>
          <span aria-hidden className="twn-rule" />
          <p className="twn-next">{TRIP_WINNERS.next}</p>
          <nav aria-label="Free China Business Trip" className="twn-links">
            {TRIP_CLOSED.links.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </section>
    </div>
  );
}
