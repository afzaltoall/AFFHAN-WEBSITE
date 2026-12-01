import { TRIP_FACTS } from "@/lib/trip-legal";

/**
 * The Free China Trip's lucky draw (the owner, 2026-11-10: "a lucky draw page which our CEO will click to draw the
 * lucky person ... our target is 5 persons, each draw 1 person"). What the server, the console and the TV screen share:
 * the seats, how they are filled, and how a person's name and city are set. No database here, so a test can load it
 * as it is.
 *
 * Five seats, the Terms' five winners, filled in order from seat 1, and nothing after them (the owner, 2026-11-30, the
 * day before the draw: "there is no waiting list only 5 winners thats it ... remove the waiting list feature and
 * option"): once all five are taken the draw is complete, and the server draws nobody more (drawOne). Someone who can't
 * take part (released, or their application taken out as spam or deleted) leaves their seat open, and the next draw
 * fills it: the Terms say the place may be drawn again in the same way (clauses 4, 6 and 13). From 2026-11-10 to
 * 2026-11-30 the seats were drawn in rounds without end, every round after the first a waiting list ("Start waiting
 * list"); all of it is gone.
 */
export const DRAW_SEATS = TRIP_FACTS.winners;

/** "live" draws are the result; "rehearsal" draws are practice on the screen and never stop anyone being drawn. */
export const DRAW_MODES = ["live", "rehearsal"] as const;
export type DrawMode = (typeof DRAW_MODES)[number];
export const isDrawMode = (v: unknown): v is DrawMode => typeof v === "string" && (DRAW_MODES as readonly string[]).includes(v);

/**
 * Who is in the draw, in words: everyone who applied (the owner, 2026-11-30: "all the 11196 users on the lucky draw
 * ... make this is random draw so true only"; the trip's Terms, clause 3, say so). No answer of theirs keeps anyone
 * out: not the passport (the rule from 2026-11-10 to 2026-11-30), not the business answer, not an employee's link.
 */
export const DRAW_POOL_RULE = "Everyone who applied, not marked spam or deleted, one chance per mobile number";

/**
 * One person in the draw as the console lists them (the owner, 2026-11-25: "show the overall the list of lucky draw set
 * persons to see"): their application (its panel opens from the name), Trip ID, name, city, country, mobile and when
 * they applied. The console's alone: the TV's list (DrawPoolEntry) never has a mobile number.
 */
export interface DrawPerson {
  id: string;
  tripId: string;
  name: string;
  city: string;
  country: string;
  phone: string;
  appliedAt: string;
}

/** One draw as the TV screen may have it: the Terms allow limited winner information to be shown, never private
 *  contact details (Privacy Policy section 12), so no mobile number, and nothing of who pressed Draw. Its Trip ID finds
 *  the person on the wall, and is shown for the person drawn (the reveal, their seat), never on the wall's tickets. */
export interface DrawCardPublic {
  id: string;
  number: number;
  tripId: string;
  name: string;
  city: string;
  country: string;
  /** ISO. */
  drawnAt: string;
  /** How many were in the draw when this one was drawn. */
  poolSize: number;
  /** Its seat (1 to 5), or null: released, or holding none (seatDraws: `unseated`). */
  seat: number | null;
  /** Released by the team (can't take part), or taken out as spam or deleted since: no longer holds a seat. */
  out: boolean;
}

/** The same draw for the console: who it is and how to reach them, who drew and who released. */
export interface DrawCardFull extends DrawCardPublic {
  applicationId: string;
  phone: string;
  drawnBy: string;
  poolHash: string;
  releasedAt: string | null;
  releasedBy: string | null;
  releaseNote: string | null;
  /** The application's own status now ("new", "handled", "spam", "deleted"). */
  status: string;
}

export interface DrawBoard<C extends DrawCardPublic = DrawCardPublic> {
  mode: DrawMode;
  /** Who can still be drawn in this mode, now. */
  poolSize: number;
  /** Every draw in this mode, in the order drawn. */
  cards: C[];
  /** The five seats: each a draw's id, or null while open. */
  seats: (string | null)[];
  /** Draws holding no seat though never released (seatDraws): none, unless an application was put back from spam or deleted after its seat was drawn again. */
  unseated: string[];
  /** The draw the screen shows large: the last one made, while it still holds its seat. */
  latest: string | null;
  /** Whether applications are still being taken (the live draw waits for them to close). */
  applicationsOpen: boolean;
  /** False when the draw's table is not in this database yet (its migration not applied). */
  ready: boolean;
}

/**
 * One person in the draw as the TV screen has them (the owner, 2026-11-10: "everyone who applied, their names in a line,
 * a list ... it scrolls, an arrow at the side, wherever it stops, that one"): Trip ID, name, city, country. Never a
 * mobile number. The wall's tickets show the name, the city and the country; the Trip ID orders the wall and finds a
 * person on it, and no ticket carries it (the owner, 2026-11-25: "trip id kaata vendam"); only the person drawn is
 * shown with theirs, from their draw (2026-11-30). The trip's Privacy Policy, section 12, says what the screen shows;
 * change the two together.
 */
export type DrawPoolEntry = [tripId: string, name: string, city: string, country: string];

/** Everyone who can be drawn in a mode now, in Trip ID order: the order the server draws from. */
export interface DrawPool {
  size: number;
  entries: DrawPoolEntry[];
  /** False when the draw's table is not in this database yet (everyone counts as not drawn). */
  ready: boolean;
}

/** Trip IDs in the order the draw puts everyone in (plain character order: TRIP-26-00001 before TRIP-26-00002). */
export const compareTripIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface Seating {
  /** The five seats, seat 1 first: each a draw's id, or null while open. */
  seats: (string | null)[];
  /** Each draw's seat (from 1), or null (released, or holding none), by its id. */
  seatOf: Record<string, number | null>;
  /** Released or taken out, in the order it happened. */
  out: string[];
  /** Drawn and never released, but holding no seat, in the order drawn (see seatDraws). */
  unseated: string[];
}

/**
 * Who holds which seat, worked out from the draws alone (never stored): every draw and every release played in the
 * order they happened. A draw takes the first open seat; a release opens its holder's seat. Someone taken out as spam
 * or deleted without a release counts as released after everything else. Restoring a release (its time cleared) is as
 * if it never happened.
 *
 * Every draw finds a seat open: the server draws only while one is (drawOne), and undoes a release only while one is
 * (restoreDraw). One way is left to a draw finding none: the application of someone released by being taken out as spam
 * or deleted, put back in Participants after their seat was drawn again. A draw that finds no seat open holds none
 * (`unseated`) until a seat opens, which it then takes before any later draw could; the console asks for one of them to
 * be marked Can't take part.
 */
export function seatDraws(
  draws: readonly { id: string; number: number; drawnAt: string; releasedAt: string | null; removed?: boolean }[],
  seats: number = DRAW_SEATS,
): Seating {
  type Step = { at: number; release: boolean; number: number; id: string };
  const steps: Step[] = [];
  // Draws in their own order, each dated no earlier than the one before it: their numbers say the order they were made.
  let since = Number.NEGATIVE_INFINITY;
  for (const d of [...draws].sort((x, y) => x.number - y.number)) {
    since = Math.max(since, Date.parse(d.drawnAt));
    steps.push({ at: since, release: false, number: d.number, id: d.id });
    if (d.releasedAt) steps.push({ at: Math.max(since, Date.parse(d.releasedAt)), release: true, number: d.number, id: d.id });
    else if (d.removed) steps.push({ at: Number.POSITIVE_INFINITY, release: true, number: d.number, id: d.id });
  }
  // In time order; at the same moment a draw before a release, and draws in their own order.
  steps.sort((a, b) => a.at - b.at || Number(a.release) - Number(b.release) || a.number - b.number);
  const held = Array.from({ length: seats }, (): string | null => null);
  const seatOf: Record<string, number | null> = {};
  const out: string[] = [];
  const unseated: string[] = [];
  for (const s of steps) {
    if (!s.release) {
      const i = held.indexOf(null);
      if (i >= 0) {
        held[i] = s.id;
        seatOf[s.id] = i + 1;
      } else {
        unseated.push(s.id);
        seatOf[s.id] = null;
      }
      continue;
    }
    out.push(s.id);
    seatOf[s.id] = null;
    const i = held.indexOf(s.id);
    if (i >= 0) {
      // Their seat opens; a draw holding none takes it, the earliest first.
      const next = unseated.shift();
      held[i] = next ?? null;
      if (next !== undefined) seatOf[next] = i + 1;
    } else {
      const k = unseated.indexOf(s.id);
      if (k >= 0) unseated.splice(k, 1);
    }
  }
  return { seats: held, seatOf, out, unseated };
}

/** The seat the next draw takes (from 1), or null once all five are taken: the draw is complete. */
export function nextSeat(board: Pick<DrawBoard, "seats">): number | null {
  const open = board.seats.indexOf(null);
  return open >= 0 ? open + 1 : null;
}

/** Whether every seat is taken: the draw is complete, and nobody more is drawn. */
export const drawComplete = (board: Pick<DrawBoard, "seats">): boolean => board.seats.length > 0 && board.seats.every(Boolean);

/** A seat in words, as the TV and the console say it: "Seat 3 of 5". */
export const seatWords = (seat: number): string => `Seat ${seat} of ${DRAW_SEATS}`;

/**
 * One winner as the trip's own page lists them (the owner, 2026-12-01, the morning of the draw: "the 5 winners are
 * selected now list their names in page now free china trip page"): their seat, Trip ID, name, city and country, as the
 * TV showed each person drawn (Privacy Policy section 12, which says the page lists them). Never a mobile number, an
 * identity document, a passport answer, or anything of who drew.
 */
export interface TripWinner {
  seat: number;
  tripId: string;
  name: string;
  city: string;
  country: string;
}

/** The live draw's winners for the trip's page: the five seats in order, each its winner, or null while open. */
export interface TripWinners {
  seats: (TripWinner | null)[];
  /** The day the first of them was drawn, in India: "1 December 2026". */
  drawnOn: string;
}

/** A live draw as the trip's page reads it: the draw, and the words of its application. */
export interface WinnerDraw {
  id: string;
  number: number;
  /** ISO. */
  drawnAt: string;
  /** ISO, or null. */
  releasedAt: string | null;
  /** The application marked spam or deleted since: as released. */
  removed: boolean;
  tripId: string;
  name: string;
  city: string;
  country: string;
}

const DAY_IN_INDIA = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * The winners as the trip's page lists them: whoever holds each seat now, seated as the console and the TV seat them
 * (seatDraws), their names and cities set as the TV sets them (personName). A seat whose winner can't take part, not
 * drawn again yet, is null. Null altogether while nobody holds a seat (no live draw yet, or it was cleared): the page
 * then shows the countdown.
 */
export function winnersOf(draws: readonly WinnerDraw[]): TripWinners | null {
  const seating = seatDraws(draws);
  const byId = new Map(draws.map((d) => [d.id, d]));
  const held = seating.seats.map((id) => (id ? (byId.get(id) ?? null) : null));
  if (!held.some(Boolean)) return null;
  const first = Math.min(...held.flatMap((d) => (d ? [Date.parse(d.drawnAt)] : [])));
  return {
    seats: held.map((d, i) =>
      d ? { seat: i + 1, tripId: d.tripId, name: personName(d.name), city: personName(d.city), country: d.country.replace(/\s+/g, " ").trim() } : null,
    ),
    drawnOn: DAY_IN_INDIA.format(first),
  };
}

/** Small words that stay small inside a name ("Mohamed bin Rashid", "Lucas da Silva"). */
const PARTICLES = new Set(["bin", "binti", "bint", "van", "von", "der", "de", "da", "di", "du"]);
/** A word's first letter, and each after an apostrophe, a full stop or a hyphen, as a capital; nothing else touched. */
const capitalise = (w: string) => w.replace(/(^|['.-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());

/**
 * A name or a city as people typed it, set for a screen, word by word: spaces tidied; every word begins with a capital
 * ("mohamed ismail" and "MOHAMED ISMAIL" -> "Mohamed Ismail"; "Mohamed Shairaz fathima Rukaiya" -> "... Fathima ...");
 * a word typed with its own capitals kept ("McDonald"); in a name of mixed case, a short word in capitals kept as
 * initials ("Rayyan Ahamed AK") and a longer one set as a name ("MOHAMED Ismail" -> "Mohamed Ismail"); particles kept
 * small after the first word ("bin", "da").
 */
export function personName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s) return s;
  const oneCase = s === s.toLowerCase() || s === s.toUpperCase();
  return s
    .split(" ")
    .map((word, i) => {
      const lower = word.toLowerCase();
      if (i > 0 && PARTICLES.has(lower) && (oneCase || word === lower)) return lower;
      if (oneCase) return capitalise(lower);
      const letters = word.replace(/[^\p{L}]/gu, "");
      if (word === word.toUpperCase() && letters !== letters.toLowerCase()) return letters.length >= 4 ? capitalise(lower) : word;
      return capitalise(word);
    })
    .join(" ");
}
