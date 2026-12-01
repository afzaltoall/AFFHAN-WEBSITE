// The Free China Trip's winners on the trip's own page (2026-12-01, the morning of the draw, the owner: "the 5 winners
// are selected now list their names in page now free china trip page"): whoever holds each live seat now, seated as the
// console and the TV seat them (src/lib/lucky-draw-shared.ts, winnersOf), with only their seat, Trip ID, name, city and
// country. The names here are made up: the repository is public.
//   npm run test:lucky-draw
import { test } from "node:test";
import assert from "node:assert/strict";
import { winnersOf } from "@/lib/lucky-draw-shared";

/** 1 December 2026, 09:45 in India. */
const T0 = Date.parse("2026-12-01T04:15:00.000Z");
const at = (s) => new Date(T0 + s * 1000).toISOString();
const draw = (n, over = {}) => ({
  id: `d${n}`,
  number: n,
  drawnAt: at(n * 60),
  releasedAt: null,
  removed: false,
  tripId: `TRIP-26-0000${n}`,
  name: `test person ${n}`,
  city: `test city ${n}`,
  country: "India",
  ...over,
});

test("nobody holds a live seat: no winners, and the page shows the countdown", () => {
  assert.equal(winnersOf([]), null);
  assert.equal(winnersOf([draw(1, { releasedAt: at(120) })]), null, "the only one drawn can't take part");
  assert.equal(winnersOf([draw(1, { removed: true })]), null, "the only one drawn taken out as spam or deleted");
});

test("five drawn: the five seats in order, with their seat, Trip ID, name, city and country only", () => {
  const w = winnersOf([1, 2, 3, 4, 5].map((n) => draw(n)));
  assert.equal(w.seats.length, 5);
  assert.deepEqual(
    w.seats.map((s) => s.seat),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(w.seats[0], { seat: 1, tripId: "TRIP-26-00001", name: "Test Person 1", city: "Test City 1", country: "India" });
  for (const s of w.seats) assert.deepEqual(Object.keys(s).sort(), ["city", "country", "name", "seat", "tripId"]);
  assert.equal(w.drawnOn, "1 December 2026");
});

test("names and cities set as the TV sets them; the country's spaces tidied", () => {
  const w = winnersOf([draw(1, { name: "  MOHAMED   ISMAIL ", city: "chennai", country: " Sri  Lanka " })]);
  assert.deepEqual(w.seats[0], { seat: 1, tripId: "TRIP-26-00001", name: "Mohamed Ismail", city: "Chennai", country: "Sri Lanka" });
  assert.deepEqual(w.seats.slice(1), [null, null, null, null]);
});

test("the day drawn is the day in India, not in UTC", () => {
  // 30 November, 19:00 UTC is 1 December, 00:30 in India.
  const w = winnersOf([draw(1, { drawnAt: "2026-11-30T19:00:00.000Z" })]);
  assert.equal(w.drawnOn, "1 December 2026");
  // The first of the winners drawn, whatever the order of the seats after a seat was drawn again.
  const later = winnersOf([draw(1, { drawnAt: "2026-12-01T04:15:00.000Z", releasedAt: "2026-12-05T04:00:00.000Z" }), draw(2), draw(3, { drawnAt: "2026-12-05T05:00:00.000Z" })]);
  assert.equal(later.drawnOn, "1 December 2026");
  assert.deepEqual(
    later.seats.map((s) => s && s.tripId),
    ["TRIP-26-00003", "TRIP-26-00002", null, null, null],
  );
});

test("a winner who can't take part leaves their seat open until it is drawn again; spam or deleted too", () => {
  const five = [1, 2, 3, 4, 5].map((n) => draw(n));
  five[2] = draw(3, { releasedAt: at(400) });
  const open = winnersOf(five);
  assert.equal(open.seats[2], null, "seat 3 open: the page says it is to be drawn again");
  assert.deepEqual(
    open.seats.map((s) => s && s.seat),
    [1, 2, null, 4, 5],
  );
  const filled = winnersOf([...five, draw(6, { drawnAt: at(500) })]);
  assert.equal(filled.seats[2].tripId, "TRIP-26-00006", "the next draw takes seat 3");
  const spam = [1, 2, 3, 4, 5].map((n) => draw(n, n === 4 ? { removed: true } : {}));
  assert.equal(winnersOf(spam).seats[3], null);
});
