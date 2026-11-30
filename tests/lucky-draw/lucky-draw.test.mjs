// The Free China Trip's lucky draw (2026-11-10): who holds which seat, worked out from the draws alone
// (src/lib/lucky-draw-shared.ts). Five seats, the Terms' five winners, and no more (the owner, 2026-11-30: "there is no
// waiting list only 5 winners thats it"): the seats fill in order from seat 1; once all five are taken the draw is
// complete; someone who can't take part leaves their seat open and the next draw fills it; Restore is as if the
// release never happened; an application taken out as spam or deleted counts as released. (From 2026-11-10 to
// 2026-11-30 the seats were drawn in rounds without end, every round after the first a waiting list.)
//   npm run test:lucky-draw
import { test } from "node:test";
import assert from "node:assert/strict";
import * as shared from "@/lib/lucky-draw-shared";
import { DRAW_SEATS, drawComplete, isDrawMode, nextSeat, personName, seatDraws, seatWords } from "@/lib/lucky-draw-shared";

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const at = (s) => new Date(T0 + s * 1000).toISOString();
/** Draws a, b, c … drawn a second apart, in order. */
const drawn = (ids) => ids.map((id, i) => ({ id, number: i + 1, drawnAt: at(i), releasedAt: null }));

test("five seats, the Terms' five winners", () => {
  assert.equal(DRAW_SEATS, 5);
  assert.ok(isDrawMode("live") && isDrawMode("rehearsal"));
  assert.ok(!isDrawMode("Live") && !isDrawMode("") && !isDrawMode(undefined) && !isDrawMode("test"));
});

test("the seats fill in order from seat 1", () => {
  const s = seatDraws(drawn(["a", "b", "c"]));
  assert.deepEqual(s.seats, ["a", "b", "c", null, null]);
  assert.equal(s.seatOf.c, 3);
  assert.equal(nextSeat(s), 4);
  assert.equal(drawComplete(s), false);
  const empty = seatDraws([]);
  assert.deepEqual(empty.seats, [null, null, null, null, null]);
  assert.equal(nextSeat(empty), 1);
  assert.equal(drawComplete(empty), false);
  assert.equal(seatWords(3), "Seat 3 of 5");
});

test("once all five are taken the draw is complete: no next seat, and no waiting list after it", () => {
  const five = seatDraws(drawn([..."abcde"]));
  assert.deepEqual(five.seats, [..."abcde"]);
  assert.equal(drawComplete(five), true);
  assert.equal(nextSeat(five), null);
  assert.deepEqual(five.unseated, []);
  assert.equal("rounds" in five, false);
  for (const gone of ["inWaitingList", "waitingNo", "roundName", "seatMark", "seatName", "placeWords", "nextRoundWords", "nextPlace", "roundFull"]) {
    assert.equal(shared[gone], undefined, `${gone} is gone`);
  }
});

test("someone who can't take part leaves their seat open, and the next draw fills it", () => {
  const d = drawn([..."abcde"]);
  d[2].releasedAt = at(60); // c, seat 3
  const s = seatDraws(d);
  assert.deepEqual(s.seats, ["a", "b", null, "d", "e"]);
  assert.deepEqual(s.out, ["c"]);
  assert.equal(s.seatOf.c, null);
  assert.equal(drawComplete(s), false);
  assert.equal(nextSeat(s), 3);
  d.push({ id: "x", number: 6, drawnAt: at(70), releasedAt: null });
  const t = seatDraws(d);
  assert.deepEqual(t.seats, ["a", "b", "x", "d", "e"]);
  assert.equal(t.seatOf.x, 3);
  assert.equal(drawComplete(t), true, "five again: complete");
});

test("Restore is as if the release never happened, while the seat is still open", () => {
  const d = drawn([..."abcde"]);
  d[1].releasedAt = at(60); // b released, seat 2 open
  assert.deepEqual(seatDraws(d).seats, ["a", null, "c", "d", "e"]);
  d[1].releasedAt = null; // b restored before anyone else was drawn
  const s = seatDraws(d);
  assert.deepEqual(s.seats, [..."abcde"]);
  assert.deepEqual(s.out, []);
  // Once the seat has been drawn again, putting b back would leave six drawn for five seats: the server refuses it
  // (restoreDraw answers "full"), and this is why.
  const e = drawn([..."abcde"]);
  e[1].releasedAt = at(60);
  e.push({ id: "x", number: 6, drawnAt: at(70), releasedAt: null });
  assert.deepEqual(seatDraws(e).seats, ["a", "x", "c", "d", "e"]);
  e[1].releasedAt = null;
  assert.deepEqual(seatDraws(e).unseated, ["x"]);
});

test("an application taken out (spam or deleted) counts as released, and the draw that fills its seat keeps it", () => {
  const d = drawn([..."abcde"]);
  d[2].removed = true; // c
  const s = seatDraws(d);
  assert.deepEqual(s.seats, ["a", "b", null, "d", "e"]);
  assert.deepEqual(s.out, ["c"]);
  assert.equal(nextSeat(s), 3);
  d.push({ id: "x", number: 6, drawnAt: at(70), releasedAt: null }); // drawn for seat 3
  const t = seatDraws(d);
  assert.deepEqual(t.seats, ["a", "b", "x", "d", "e"], "x keeps the seat it was drawn for");
  assert.deepEqual(t.unseated, []);
  d[2].releasedAt = at(60);
  assert.deepEqual(seatDraws(d).out, ["c"], "released and taken out: out once");
});

test("a draw left without a seat (an application put back after its seat was drawn again) takes the next seat that opens", () => {
  // x was drawn while c was out as spam; c has since been put back in Participants.
  const d = drawn([..."abcde"]);
  d.push({ id: "x", number: 6, drawnAt: at(70), releasedAt: null });
  const s = seatDraws(d);
  assert.deepEqual(s.seats, [..."abcde"]);
  assert.deepEqual(s.unseated, ["x"]);
  assert.equal(s.seatOf.x, null);
  assert.equal(drawComplete(s), true, "no draw while six are drawn for five seats");
  d[3].releasedAt = at(90); // d can't take part
  const t = seatDraws(d);
  assert.deepEqual(t.seats, ["a", "b", "c", "x", "e"], "x takes the seat that opens");
  assert.deepEqual(t.unseated, []);
  assert.equal(t.seatOf.x, 4);
  // Or the one without a seat is the one who can't take part: nothing else moves.
  const e = drawn([..."abcde"]);
  e.push({ id: "x", number: 6, drawnAt: at(70), releasedAt: at(95) });
  const u = seatDraws(e);
  assert.deepEqual(u.seats, [..."abcde"]);
  assert.deepEqual(u.unseated, []);
  assert.deepEqual(u.out, ["x"]);
});

test("draws keep their own order whatever their clocks say, and a release never comes before its draw", () => {
  const d = [
    { id: "first", number: 1, drawnAt: at(5), releasedAt: null },
    { id: "second", number: 2, drawnAt: at(4), releasedAt: null },
  ];
  assert.deepEqual(seatDraws(d).seats.slice(0, 2), ["first", "second"]);
  assert.deepEqual(seatDraws([...d].reverse()).seats.slice(0, 2), ["first", "second"]);
  const e = [
    { id: "a", number: 1, drawnAt: at(10), releasedAt: null },
    { id: "b", number: 2, drawnAt: at(9), releasedAt: at(9.5) },
  ];
  const s = seatDraws(e);
  assert.deepEqual(s.seats.slice(0, 2), ["a", null]);
  assert.deepEqual(s.out, ["b"]);
});

test("names and cities are set for a screen, word by word", () => {
  assert.equal(personName("mohamed ismail"), "Mohamed Ismail");
  assert.equal(personName("MOHAMED ISMAIL"), "Mohamed Ismail");
  assert.equal(personName("  priya    dharshini "), "Priya Dharshini");
  assert.equal(personName("abdul-rahman"), "Abdul-Rahman");
  assert.equal(personName("o'brien"), "O'Brien");
  assert.equal(personName("s.k. rahman"), "S.K. Rahman");
  assert.equal(personName("Mohamed Shairaz fathima Rukaiya"), "Mohamed Shairaz Fathima Rukaiya", "a word left small gets its capital");
  assert.equal(personName("Rayyan Ahamed AK"), "Rayyan Ahamed AK", "initials stay");
  assert.equal(personName("MOHAMED Ismail"), "Mohamed Ismail");
  assert.equal(personName("McDonald"), "McDonald", "a word's own capitals kept");
  assert.equal(personName("Kumar R"), "Kumar R");
  assert.equal(personName("S. Venkatesh"), "S. Venkatesh");
  assert.equal(personName("MOHAMED BIN RASHID"), "Mohamed bin Rashid");
  assert.equal(personName("Mohamed bin Rashid"), "Mohamed bin Rashid");
  assert.equal(personName("chennai sevenwells"), "Chennai Sevenwells");
  assert.equal(personName("CHENNAI"), "Chennai");
  assert.equal(personName(""), "");
  assert.equal(personName("   "), "");
  assert.equal(personName("அருண் குமார்"), "அருண் குமார்", "a script without capitals is left as it is");
});
