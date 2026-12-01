import "server-only";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { applicationWindow } from "@/lib/trip-application";
import {
  DRAW_SEATS,
  compareTripIds,
  personName,
  seatDraws,
  winnersOf,
  type DrawBoard,
  type DrawCardFull,
  type DrawCardPublic,
  type DrawMode,
  type DrawPerson,
  type DrawPool,
  type DrawPoolEntry,
  type TripWinners,
} from "@/lib/lucky-draw-shared";

/**
 * The Free China Trip's lucky draw (the owner, 2026-11-10; lib/lucky-draw-shared.ts has the seats). Every draw is a row
 * of TripDraw, read and written in plain SQL as TripStage is: a database without the table yet (its migration not
 * applied) reads as no draws, with `ready` false, rather than failing.
 *
 * Who is in the draw: everyone who applied, every application not marked spam or deleted, one chance per person (one
 * per mobile number: someone who applied twice, through "Registered again", is in once, by their first application),
 * not already drawn in this mode; whatever they answered and however they applied. That is the rule since 2026-11-30,
 * the day before the draw (the owner: "all the 11196 users on the lucky draw ... dont make the 1 to 3 users as 1 to
 * 1500 ... make this is random draw so true only"; Terms clause 3 says so): 11,196 people that morning. Every seat is
 * drawn from all of them. Before then: a valid passport was asked (2026-11-10 to 2026-11-30), "Yes, I run a business"
 * and no employee's link (2026-11-25 to 2026-11-27), seats 1 to 3 only from the first 1,540 applications (2026-11-23 to
 * 2026-11-30), and for some hours a seat given before the draw (2026-11-27); all gone.
 *
 * Five winners and no more (the owner, 2026-11-30: "there is no waiting list only 5 winners thats it"): a draw is made
 * only while one of the five seats is open, and a release is undone only while one is (heldNow below). A seat opens
 * when its holder can't take part, and the next draw fills it.
 *
 * How one is drawn: in one transaction holding the draw's own lock (two presses at once are drawn one after the
 * other, never the same person twice), everyone in the draw is read and put in Trip ID order, one is chosen with the
 * operating system's cryptographic random numbers (crypto.randomInt: every one equally likely, Terms clause 3), and
 * the row records who, how many were in the draw and a fingerprint of exactly who they were (sha256 of their Trip IDs
 * in order), so the draw can be shown to be what it says.
 */

/** Not drawn yet in `mode`: neither this application nor another from the same mobile number. */
const notDrawn = (mode: DrawMode) => Prisma.sql`
    AND NOT EXISTS (
      SELECT 1 FROM "TripDraw" d JOIN "TripApplication" b ON b."id" = d."applicationId"
      WHERE d."mode" = ${mode}
        AND (b."id" = a."id" OR (a."customerKey" IS NOT NULL AND b."customerKey" = a."customerKey"))
    )`;

/**
 * Everyone in the draw in `mode`, now: one row a person. `drawn` false leaves out the check against earlier draws, for
 * a database without the draw's table yet, where nobody can have been drawn.
 */
const pool = (mode: DrawMode, drawn = true) => Prisma.sql`
  SELECT DISTINCT ON (COALESCE(a."customerKey", a."id")) a."id", a."referenceNo", a."fullName", a."city", a."country"
  FROM "TripApplication" a
  WHERE a."status" NOT IN ('spam', 'deleted')${drawn ? notDrawn(mode) : Prisma.empty}
  ORDER BY COALESCE(a."customerKey", a."id"), a."createdAt", a."id"`;

/**
 * The pool as one row of arrays, a column each, in the same order (one pass over the pool), never a row a person: the
 * same people, but a value a column crosses a long link far faster than six thousand rows. Measured from Chennai to
 * the database in the United States, as a localhost runs (2026-11-12, the owner: "romba slow"): 1.9 s as rows, 0.6 s
 * as these arrays, and 0.25 s for the Trip IDs alone, all a draw needs (poolTripIds). Beside the database, as on
 * Vercel, either is quick. Their order is put right here, in Trip ID order (compareTripIds), never left to the database.
 */
const poolArrays = (mode: DrawMode, drawn = true) => Prisma.sql`
  SELECT array_agg(p."referenceNo") AS "tripIds", array_agg(p."fullName") AS "names", array_agg(p."city") AS "cities", array_agg(p."country") AS "countries"
  FROM (${pool(mode, drawn)}) p`;

/** Everyone in the draw in `mode` now, as their Trip IDs alone, in one array: who they are is all a draw needs. */
const poolTripIds = (mode: DrawMode) => Prisma.sql`SELECT array_agg(p."referenceNo") FROM (${pool(mode)}) p`;

/** The draw's own lock: one draw at a time, and (2026-11-23) no release or restore while a draw is being made. */
const DRAW_LOCK = Prisma.sql`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('affhan-trip-lucky-draw'))`;

/**
 * How many of `mode`'s draws hold a seat now, as one value: drawn, never released, their application not taken out as
 * spam or deleted. seatDraws seats every one of them while there are five or fewer (a seat opened by a release or by
 * someone taken out goes to the next draw), so the draw is complete when this is five.
 */
const heldNow = (mode: DrawMode) => Prisma.sql`(
  SELECT count(*)::int FROM "TripDraw" d JOIN "TripApplication" a ON a."id" = d."applicationId"
  WHERE d."mode" = ${mode} AND d."releasedAt" IS NULL AND a."status" NOT IN ('spam', 'deleted'))`;

/** The pool's arrays (null for none: array_agg over nobody). */
interface PoolArrays {
  tripIds: string[] | null;
  names: string[] | null;
  cities: string[] | null;
  countries: string[] | null;
}

/** The table is not there yet: its migration has not been applied to this database. */
function isMissingTable(e: unknown): boolean {
  const text = e instanceof Error ? e.message : String(e);
  return /relation "TripDraw" does not exist|42P01/.test(text);
}

interface Row {
  id: string;
  number: number;
  applicationId: string;
  drawnAt: Date;
  drawnBy: string;
  poolSize: number;
  poolHash: string;
  releasedAt: Date | null;
  releasedBy: string | null;
  releaseNote: string | null;
  referenceNo: string;
  fullName: string;
  phone: string;
  city: string;
  country: string;
  status: string;
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
const removed = (status: string) => status === "spam" || status === "deleted";

export async function drawBoard(mode: DrawMode, full: true): Promise<DrawBoard<DrawCardFull>>;
export async function drawBoard(mode: DrawMode, full: false): Promise<DrawBoard<DrawCardPublic>>;
/**
 * The board in `mode`: every draw in order, the seats worked out from them (seatDraws), who can still be drawn, and the
 * one the screen shows large. `full` for the console (a mobile number to call, who drew, the fingerprint, who released
 * and why); otherwise only what the TV screen may show.
 */
export async function drawBoard(mode: DrawMode, full: boolean): Promise<DrawBoard<DrawCardFull> | DrawBoard<DrawCardPublic>> {
  const applicationsOpen = applicationWindow() !== "closed";
  let rows: Row[];
  let poolSize: number;
  try {
    [rows, poolSize] = await Promise.all([
      prisma.$queryRaw<Row[]>`
        SELECT d."id", d."number", d."applicationId", d."drawnAt", d."drawnBy", d."poolSize", d."poolHash",
               d."releasedAt", d."releasedBy", d."releaseNote",
               a."referenceNo", a."fullName", a."phone", a."city", a."country", a."status"
        FROM "TripDraw" d JOIN "TripApplication" a ON a."id" = d."applicationId"
        WHERE d."mode" = ${mode}
        ORDER BY d."number"`,
      prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM (${pool(mode)}) p`.then((r) => r[0]?.n ?? 0),
    ]);
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    // Nobody can have been drawn without the table: everyone in the draw, counted as the pool counts them.
    const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM (${pool(mode, false)}) p`;
    const open = Array.from({ length: DRAW_SEATS }, () => null);
    return { mode, poolSize: n, cards: [], seats: open, unseated: [], latest: null, applicationsOpen, ready: false };
  }
  const seating = seatDraws(rows.map((r) => ({ id: r.id, number: r.number, drawnAt: iso(r.drawnAt)!, releasedAt: iso(r.releasedAt), removed: removed(r.status) })));
  const out = new Set(seating.out);
  const cards = rows.map((r): DrawCardFull => ({
    id: r.id,
    number: r.number,
    tripId: r.referenceNo,
    name: personName(r.fullName),
    city: personName(r.city),
    country: r.country,
    drawnAt: iso(r.drawnAt)!,
    poolSize: r.poolSize,
    seat: seating.seatOf[r.id] ?? null,
    out: out.has(r.id),
    applicationId: r.applicationId,
    phone: r.phone,
    drawnBy: r.drawnBy,
    poolHash: r.poolHash,
    releasedAt: iso(r.releasedAt),
    releasedBy: r.releasedBy,
    releaseNote: r.releaseNote,
    status: r.status,
  }));
  const last = cards.at(-1);
  const board = {
    mode,
    poolSize,
    seats: seating.seats,
    unseated: seating.unseated,
    latest: last && last.seat !== null ? last.id : null,
    applicationsOpen,
    ready: true,
  };
  if (full) return { ...board, cards };
  return {
    ...board,
    cards: cards.map(
      ({ id, number, tripId, name, city, country, drawnAt, poolSize: size, seat, out: gone }): DrawCardPublic => ({
        id,
        number,
        tripId,
        name,
        city,
        country,
        drawnAt,
        poolSize: size,
        seat,
        out: gone,
      }),
    ),
  };
}

/**
 * The live draw's winners, for the trip's own page (the owner, 2026-12-01, the morning of the draw: "the 5 winners are
 * selected now list their names in page now free china trip page"; winnersOf seats them). Only what the TV showed of
 * each person drawn: Trip ID, name, city and country, never a mobile number or who drew. Rehearsal draws never. Null
 * while nobody holds a live seat, or before the draw's table is in this database.
 */
export async function tripWinners(): Promise<TripWinners | null> {
  let rows: { id: string; number: number; drawnAt: Date; releasedAt: Date | null; status: string; referenceNo: string; fullName: string; city: string; country: string }[];
  try {
    rows = await prisma.$queryRaw`
      SELECT d."id", d."number", d."drawnAt", d."releasedAt", a."status", a."referenceNo", a."fullName", a."city", a."country"
      FROM "TripDraw" d JOIN "TripApplication" a ON a."id" = d."applicationId"
      WHERE d."mode" = 'live'
      ORDER BY d."number"`;
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
  return winnersOf(
    rows.map((r) => ({
      id: r.id,
      number: r.number,
      drawnAt: iso(r.drawnAt)!,
      releasedAt: iso(r.releasedAt),
      removed: removed(r.status),
      tripId: r.referenceNo,
      name: r.fullName,
      city: r.city,
      country: r.country,
    })),
  );
}

/**
 * Everyone who can be drawn in `mode` now, in the order the draw puts them, for the TV screen's list (the owner,
 * 2026-11-10: the names scroll past an arrow and the draw stops on one): Trip ID, name, city and country, nothing else.
 */
export async function drawPool(mode: DrawMode): Promise<DrawPool> {
  let cols: PoolArrays | undefined;
  let ready = true;
  try {
    [cols] = await prisma.$queryRaw<PoolArrays[]>(poolArrays(mode));
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    ready = false;
    [cols] = await prisma.$queryRaw<PoolArrays[]>(poolArrays(mode, false));
  }
  const tripIds = cols?.tripIds ?? [];
  const names = cols?.names ?? [];
  const cities = cols?.cities ?? [];
  const countries = cols?.countries ?? [];
  const entries = tripIds.map((tripId, k): DrawPoolEntry => [tripId, personName(names[k] ?? ""), personName(cities[k] ?? ""), countries[k] ?? ""]);
  entries.sort((a, b) => compareTripIds(a[0], b[0]));
  return { size: entries.length, ready, entries };
}

/**
 * Who the draw lets in, drawn or not: the pool without its "not drawn yet" step, so one application a mobile number,
 * the first. For Participants' Lucky draw filter and its audit (the owner, 2026-11-25: "which is selected for lucky
 * draw too have to show separately ... which is this to audit and check for us"): the draw's own query, so the two can
 * never disagree about who is in it.
 */
export async function drawEligibleIds(): Promise<Set<string>> {
  const [row] = await prisma.$queryRaw<{ ids: string[] | null }[]>(Prisma.sql`SELECT array_agg(p."id") AS ids FROM (${pool("live", false)}) p`);
  return new Set(row?.ids ?? []);
}

/**
 * Everyone who can be drawn in `mode` now, for the console's own list (the owner, 2026-11-25: "show the overall the
 * list of lucky draw set persons to see"): the pool itself, so exactly who the draw holds, with each one's application
 * (its panel), mobile and when they applied, in Trip ID order. Read as columns of arrays, as the TV's list is. The
 * admin's own session only (its route), never the TV's pass.
 */
export async function drawPeople(mode: DrawMode): Promise<{ ready: boolean; people: DrawPerson[] }> {
  const columns = (drawn: boolean) => Prisma.sql`
    SELECT array_agg(p."id") AS ids, array_agg(p."referenceNo") AS "tripIds", array_agg(p."fullName") AS names,
           array_agg(p."city") AS cities, array_agg(p."country") AS countries, array_agg(a."phone") AS phones,
           array_agg(a."createdAt") AS applied
    FROM (${pool(mode, drawn)}) p JOIN "TripApplication" a ON a."id" = p."id"`;
  interface Columns {
    ids: string[] | null;
    tripIds: string[] | null;
    names: string[] | null;
    cities: string[] | null;
    countries: string[] | null;
    phones: string[] | null;
    applied: Date[] | null;
  }
  let cols: Columns | undefined;
  let ready = true;
  try {
    [cols] = await prisma.$queryRaw<Columns[]>(columns(true));
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    ready = false;
    [cols] = await prisma.$queryRaw<Columns[]>(columns(false));
  }
  const ids = cols?.ids ?? [];
  const people = ids.map(
    (id, k): DrawPerson => ({
      id,
      tripId: cols?.tripIds?.[k] ?? "",
      name: personName(cols?.names?.[k] ?? ""),
      city: personName(cols?.cities?.[k] ?? ""),
      country: cols?.countries?.[k] ?? "",
      phone: cols?.phones?.[k] ?? "",
      appliedAt: iso(cols?.applied?.[k] ?? null) ?? "",
    }),
  );
  people.sort((a, b) => compareTripIds(a.tripId, b.tripId));
  return { ready, people };
}

export type DrawResult = { ok: true; id: string; again: boolean } | { ok: false; reason: "empty" | "complete" | "not_ready" };

/**
 * One draw in `mode`, for the press `requestId` (the screen's own id for it): the same press sent again (its answer
 * lost on the way back) gets the draw it already made, never a second person. `by`: who pressed Draw. Nobody is drawn
 * once the five seats are held ("complete").
 */
export async function drawOne(mode: DrawMode, requestId: string, by: string): Promise<DrawResult> {
  try {
    return await prisma.$transaction(
      async (tx): Promise<DrawResult> => {
        // One draw at a time, wherever Draw is pressed: held until this transaction ends.
        await tx.$queryRaw(DRAW_LOCK);
        // After the lock (it sees every draw made before it): this press's draw if it was made already, and how many
        // hold a seat, in one read.
        const [{ done, held }] = await tx.$queryRaw<{ done: string | null; held: number }[]>`
          SELECT (SELECT "id" FROM "TripDraw" WHERE "requestId" = ${requestId} LIMIT 1) AS "done", ${heldNow(mode)} AS "held"`;
        if (done) return { ok: true, id: done, again: true };
        // Five winners and no more (the owner, 2026-11-30: "only 5 winners thats it").
        if (held >= DRAW_SEATS) return { ok: false, reason: "complete" };
        // Everyone still in the draw (unique: one a person), in the list's own order: every seat is drawn from all of them.
        const [{ tripIds }] = await tx.$queryRaw<{ tripIds: string[] | null }[]>`SELECT (${poolTripIds(mode)}) AS "tripIds"`;
        const everyone = (tripIds ?? []).sort(compareTripIds);
        if (!everyone.length) return { ok: false, reason: "empty" };
        const poolHash = crypto.createHash("sha256").update(everyone.join("\n")).digest("hex");
        const chosen = everyone[crypto.randomInt(everyone.length)];
        const id = crypto.randomUUID();
        // The application with the Trip ID chosen, numbered after the mode's last draw, in one statement (a trip to the
        // database fewer). Dated now, after the lock (never the transaction's start, now(), which a press that waited
        // for the lock would date before the draw it waited for): draws are dated in the order they were made.
        const inserted = await tx.$executeRaw`
          INSERT INTO "TripDraw" ("id", "mode", "number", "applicationId", "drawnAt", "drawnBy", "poolSize", "poolHash", "requestId")
          SELECT ${id}, ${mode}, (SELECT COALESCE(MAX(d."number"), 0) + 1 FROM "TripDraw" d WHERE d."mode" = ${mode}), a."id",
                 clock_timestamp() AT TIME ZONE 'UTC', ${by}, ${everyone.length}, ${poolHash}, ${requestId}
          FROM "TripApplication" a WHERE a."referenceNo" = ${chosen}`;
        if (inserted !== 1) throw new Error(`the Trip ID drawn, ${chosen}, is not one application`);
        return { ok: true, id, again: false };
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
  } catch (e) {
    if (isMissingTable(e)) return { ok: false, reason: "not_ready" };
    throw e;
  }
}

/**
 * Someone drawn can't take part: released, with who and why. Their seat opens, and the next draw fills it first. Under
 * the draw's lock, so no draw is being made while it changes.
 */
export async function releaseDraw(id: string, by: string, note: string | null): Promise<boolean> {
  const n = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw(DRAW_LOCK);
      return tx.$executeRaw`
        UPDATE "TripDraw" SET "releasedAt" = clock_timestamp() AT TIME ZONE 'UTC', "releasedBy" = ${by}, "releaseNote" = ${note}
        WHERE "id" = ${id} AND "releasedAt" IS NULL`;
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
  return n > 0;
}

/**
 * A release undone (made by mistake): as if it had never happened (seatDraws plays the draws again without it). Under
 * the draw's lock. Never a sixth winner: refused ("full") while all five seats are held, as they are once the seat it
 * opened has been drawn again; marking someone Can't take part first opens one.
 */
export async function restoreDraw(id: string): Promise<"restored" | "unchanged" | "full"> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw(DRAW_LOCK);
      const [row] = await tx.$queryRaw<{ mode: DrawMode; released: boolean; removed: boolean }[]>`
        SELECT d."mode", d."releasedAt" IS NOT NULL AS "released", a."status" IN ('spam', 'deleted') AS "removed"
        FROM "TripDraw" d JOIN "TripApplication" a ON a."id" = d."applicationId"
        WHERE d."id" = ${id}`;
      if (!row?.released) return "unchanged";
      // Someone whose application is out as spam or deleted holds no seat, restored or not.
      if (!row.removed) {
        const [{ held }] = await tx.$queryRaw<{ held: number }[]>`SELECT ${heldNow(row.mode)} AS "held"`;
        if (held >= DRAW_SEATS) return "full";
      }
      const n = await tx.$executeRaw`
        UPDATE "TripDraw" SET "releasedAt" = NULL, "releasedBy" = NULL, "releaseNote" = NULL
        WHERE "id" = ${id} AND "releasedAt" IS NOT NULL`;
      return n > 0 ? "restored" : "unchanged";
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}

/**
 * Every draw of `mode` gone, so its next draw starts from seat 1 and everyone drawn is back in the draw: the rehearsal's
 * after practice, or the live draw's after a test on the live screen (the owner, 2026-11-27: "even im a admin if i want
 * to test in live draw also ... we wanted to test on live too but it show the draw person is the winner"). The other
 * mode's draws are never touched. Under the draw's lock, so no draw is being made meanwhile.
 */
export async function clearDraws(mode: DrawMode): Promise<number> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(DRAW_LOCK);
        return tx.$executeRaw`DELETE FROM "TripDraw" WHERE "mode" = ${mode}`;
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
  } catch (e) {
    if (isMissingTable(e)) return 0;
    throw e;
  }
}

/** The mode a draw belongs to, or null when there is no such draw. */
export async function drawModeOf(id: string): Promise<DrawMode | null> {
  try {
    const rows = await prisma.$queryRaw<{ mode: string }[]>`SELECT "mode" FROM "TripDraw" WHERE "id" = ${id} LIMIT 1`;
    const mode = rows[0]?.mode;
    return mode === "live" || mode === "rehearsal" ? mode : null;
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
}
