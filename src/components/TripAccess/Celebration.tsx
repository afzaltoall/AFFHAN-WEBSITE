"use client";

import { useEffect, useRef } from "react";
import { isLite } from "@/components/CinematicExperience/lite";
import { OPENING, flipAt } from "./winners-opening";

/** Foil confetti, each colour [lit, turned away]: golds and champagne, now and then the trip's crimson. */
const FOIL: readonly (readonly [string, string])[] = [
  ["#f8dea0", "#9c7029"],
  ["#eec66d", "#86621f"],
  ["#fff2d2", "#b69654"],
  ["#d9ab52", "#6b4c16"],
  ["#f3d08a", "#7d5a1d"],
  ["#e34a60", "#7c1124"],
];
const FOIL_WEIGHTS = [5, 5, 3, 4, 4, 1];
const FOIL_TOTAL = FOIL_WEIGHTS.reduce((a, b) => a + b, 0);
/** The crimson, which never glints white. */
const CRIMSON = 5;
/** A flake facing the light full on. */
const GLINT = "#fffbea";
/** The fireworks' stars: gold, champagne, amber, warm white. */
const STARS = ["255,214,128", "255,236,196", "246,182,78", "255,246,226"] as const;

/** How fast a flake loses the cannon's push (per second), and its fall: it settles at FALL / DRAG. */
const DRAG = 2.4;
const FALL = 300;
/** The most flakes at once. */
const MAX_FLAKES = 360;
/** Into a ticket's turn, the moment it faces the room: its burst of light. */
const FACE_UP = 0.42;

type Flake = { x: number; y: number; vx: number; vy: number; w: number; h: number; a: number; va: number; f: number; vf: number; c: number; sw: number; sp: number };
type Star = { x: number; y: number; px: number; py: number; vx: number; vy: number; age: number; life: number; c: number; r: number; drag: number };
type Rocket = { x: number; y: number; vx: number; vy: number; g: number; top: number; c: number };
type Flash = { x: number; y: number; age: number; r: number };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function foil(): number {
  let r = Math.random() * FOIL_TOTAL;
  for (let i = 0; i < FOIL_WEIGHTS.length; i++) {
    r -= FOIL_WEIGHTS[i];
    if (r < 0) return i;
  }
  return 0;
}

/**
 * The winners' evening, behind the trip's page (TripWinnersExperience), on the opening's own clock
 * (winners-opening.ts): as each ticket turns face up, a burst of gold light behind it, spilling round its edges; once
 * all five are, the finale: gold foil confetti thrown up from both lower corners, turning as it falls and catching the
 * light, and on a computer fireworks of the TV's colours (gold, champagne, amber) bursting out at the sides, their stars
 * trailing, falling and crackling as they go out. Afterwards, on a computer, a few flakes go on falling and now and then
 * another firework goes up; a phone settles (the ink is the ground there, lite.ts). A click or a tap on the page throws
 * a handful of confetti from where it was.
 *
 * Behind the words and the tickets, never over a letter, as the TV's confetti and fireworks are (the owner's rule for
 * the draw's reveal). One canvas the size of the window; drawn only while the tab is seen, left clear once nothing is
 * on it. Nothing at all under reduced motion. `seats`: which of the five hold a winner (an open seat gets no burst).
 */
export function Celebration({ seats }: { seats: boolean[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const held = seats.join(",");

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lite = isLite();
    const filled = held.split(",").map((s) => s === "true");

    let W = 0;
    let H = 0;
    let dpr = 1;
    /** Sizes, from a computer's window; vertical speeds, from its height. */
    let S = 1;
    let SY = 1;
    /** Whether the canvas holds a picture still to be cleared. */
    let dirty = true;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.75 : 2);
      // The canvas's own box: the window without its scrollbar.
      const box = canvas.getBoundingClientRect();
      W = box.width || window.innerWidth;
      H = box.height || window.innerHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      S = Math.max(0.7, Math.min(1.25, Math.min(W, H * 1.5) / 1000));
      SY = Math.max(0.6, H / 900);
      dirty = true;
    };

    const flakes: Flake[] = [];
    const stars: Star[] = [];
    const rockets: Rocket[] = [];
    const flashes: Flash[] = [];

    const flake = (x: number, y: number, vx: number, vy: number): Flake => ({
      x,
      y,
      vx,
      vy,
      w: rnd(5, 10) * S,
      h: rnd(8, 16) * S,
      a: rnd(0, Math.PI * 2),
      va: rnd(-3.5, 3.5),
      f: rnd(0, Math.PI * 2),
      vf: rnd(3, 10) * (Math.random() < 0.5 ? -1 : 1),
      c: foil(),
      sw: rnd(14, 46) * S,
      sp: rnd(0, Math.PI * 2),
    });

    /** Confetti thrown up from a lower corner, towards the middle. */
    const cannon = (fromLeft: boolean, n: number) => {
      const dir = fromLeft ? 1 : -1;
      for (let i = 0; i < n && flakes.length < MAX_FLAKES; i++) {
        const up = (rnd(50, 76) * Math.PI) / 180;
        const speed = H * rnd(1.15, 2.5);
        flakes.push(flake(fromLeft ? -6 : W + 6, H * rnd(0.9, 1.0), Math.cos(up) * speed * dir, -Math.sin(up) * speed));
      }
    };

    /** A handful of confetti from a point, upwards. */
    const pop = (x: number, y: number, n = 26) => {
      for (let i = 0; i < n && flakes.length < MAX_FLAKES; i++) {
        const up = ((-90 + rnd(-55, 55)) * Math.PI) / 180;
        const speed = rnd(380, 900) * S;
        flakes.push(flake(x, y, Math.cos(up) * speed, Math.sin(up) * speed));
      }
    };

    /** Stars bursting from a point, all round, and a flash: a firework's burst, or the light behind a ticket. */
    const burst = (x: number, y: number, c: number, n: number, speed: number, life: [number, number]) => {
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + rnd(-0.06, 0.06);
        const v = speed * rnd(0.6, 1) * (Math.random() < 0.18 ? 0.5 : 1);
        stars.push({
          x,
          y,
          px: x,
          py: y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v,
          age: 0,
          life: rnd(life[0], life[1]),
          c: Math.random() < 0.7 ? c : Math.floor(Math.random() * STARS.length),
          r: rnd(1.1, 2.1) * Math.max(0.85, S),
          drag: rnd(1.5, 2.1),
        });
      }
      flashes.push({ x, y, age: 0, r: 150 * S });
    };

    /** A rocket from the foot of the window, bursting at `top` (its highest point). */
    const launch = (x: number, top: number) => {
      const g = 900 * S;
      const rise = H + 12 - top;
      rockets.push({ x, y: H + 12, vx: rnd(-14, 14) * S, vy: -Math.sqrt(2 * g * Math.max(rise, 40)), g, top, c: Math.floor(Math.random() * STARS.length) });
    };

    /** A firework bursts high beside the words on a computer, away from the middle where they are read. Under 900px
     *  there is no side free of words: no fireworks, as the film's stars were taken off phones for being behind the
     *  words (the owner, 2026-10-13). */
    const fire = (left: boolean) => {
      if (W < 900) return;
      launch(W * (left ? rnd(0.04, 0.16) : rnd(0.84, 0.96)), H * rnd(0.1, 0.32));
    };

    /** Ticket `i` faces the room: light bursts behind it, spilling round its edges, and a little confetti over it. */
    const faceUp = (i: number) => {
      const seat = document.querySelectorAll(".twn-seat")[i];
      if (!seat || !filled[i]) return;
      const r = seat.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      burst(cx, cy, 0, lite ? 30 : 44, Math.max(r.width, r.height) * 0.9, [0.6, 1.05]);
      pop(cx, r.top, lite ? 10 : 16);
    };

    // The opening, in seconds from the page's first paint (winners-opening.ts): each ticket's light as it faces up,
    // then the finale.
    const opening: { at: number; run: () => void }[] = [
      ...filled.map((_, i) => ({ at: flipAt(i) + FACE_UP, run: () => faceUp(i) })),
      { at: OPENING.finale, run: () => (cannon(true, lite ? 46 : 80), cannon(false, lite ? 46 : 80)) },
      { at: OPENING.finale + 0.1, run: () => fire(true) },
      { at: OPENING.finale + 0.42, run: () => fire(false) },
      { at: OPENING.finale + 1.15, run: () => fire(true) },
      { at: OPENING.finale + 1.5, run: () => fire(false) },
      { at: OPENING.finale + 1.7, run: () => (cannon(true, lite ? 16 : 26), cannon(false, lite ? 16 : 26)) },
      { at: OPENING.finale + 2.3, run: () => (fire(true), fire(false)) },
    ].sort((a, b) => a.at - b.at);
    let next = 0;
    // The page's CSS runs from its first paint; the script may come later. Keep its clock when that was soon before,
    // and start the clock now otherwise (a page opened from inside the site, whose CSS starts as it mounts too).
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
    const since = fcp === undefined ? 0 : (performance.now() - fcp) / 1000;
    let t = since < 3 ? since : 0;
    let nextRocket = OPENING.finale + 4.5;
    let nextFlake = OPENING.finale + 2.5;

    const step = (dt: number) => {
      t += dt;
      while (next < opening.length && t >= opening[next].at) {
        // A moment more than a second gone (a slow start) is let go, but the finale.
        const late = t - opening[next].at > 1 && opening[next].at < OPENING.finale;
        if (!late) opening[next].run();
        next++;
      }
      if (!lite && t > OPENING.finale + 2.5) {
        if (t >= nextRocket) {
          fire(Math.random() < 0.5);
          nextRocket = t + rnd(4.5, 8);
        }
        if (t >= nextFlake && flakes.length < 46) {
          flakes.push(flake(rnd(0, W), -20, rnd(-10, 10), rnd(55, 105) * SY));
          nextFlake = t + rnd(0.45, 0.95);
        }
      }
      const k = Math.exp(-DRAG * dt);
      const g = FALL * SY * dt;
      for (let i = flakes.length - 1; i >= 0; i--) {
        const p = flakes[i];
        p.vx *= k;
        p.vy = p.vy * k + g;
        p.x += (p.vx + Math.sin(t * 2.1 + p.sp) * p.sw) * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        p.f += p.vf * dt;
        if (p.y > H + 40 || p.x < -80 || p.x > W + 80) flakes.splice(i, 1);
      }
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy += r.g * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        if (r.vy >= -30 || r.y <= r.top) {
          burst(r.x, r.y, r.c, 72, 190 * S * rnd(0.85, 1.15), [1.25, 2.1]);
          rockets.splice(i, 1);
        }
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i];
        s.px = s.x;
        s.py = s.y;
        const sk = Math.exp(-s.drag * dt);
        s.vx *= sk;
        s.vy = s.vy * sk + 95 * S * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.age += dt;
        if (s.age >= s.life) stars.splice(i, 1);
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        flashes[i].age += dt;
        if (flashes[i].age >= 0.45) flashes.splice(i, 1);
      }
    };

    const draw = () => {
      const busy = flakes.length + stars.length + rockets.length + flashes.length > 0;
      if (!busy && !dirty) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      dirty = busy;
      if (!busy) return;
      ctx.globalCompositeOperation = "lighter";
      for (const f of flashes) {
        const p = f.age / 0.45;
        const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        glow.addColorStop(0, `rgba(255,226,160,${(0.3 * (1 - p)).toFixed(3)})`);
        glow.addColorStop(1, "rgba(255,226,160,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      ctx.lineCap = "round";
      for (const r of rockets) {
        ctx.strokeStyle = "rgba(255,222,160,0.75)";
        ctx.lineWidth = 2 * S;
        ctx.beginPath();
        ctx.moveTo(r.x - r.vx * 0.03, r.y - r.vy * 0.03);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
      }
      for (const s of stars) {
        const p = s.age / s.life;
        let a = Math.pow(1 - p, 1.3);
        // Crackling as it goes out.
        if (p > 0.62 && Math.random() < 0.55) a *= 0.2;
        ctx.strokeStyle = `rgba(${STARS[s.c]},${a.toFixed(3)})`;
        ctx.lineWidth = s.r;
        ctx.beginPath();
        ctx.moveTo(s.px - (s.x - s.px) * 2.2, s.py - (s.y - s.py) * 2.2);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";
      // Each flake a foil rectangle turning over: its colour lit or turned away, and white the moment it faces the light.
      for (const p of flakes) {
        const flip = Math.cos(p.f);
        const c = Math.cos(p.a);
        const s = Math.sin(p.a);
        ctx.setTransform(dpr * c, dpr * s, -dpr * s * flip, dpr * c * flip, dpr * p.x, dpr * p.y);
        const [lit, away] = FOIL[p.c];
        ctx.fillStyle = flip > 0.94 && p.c !== CRIMSON ? GLINT : flip > 0 ? lit : away;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    /** Whether anything is left to move: on a phone, once the opening is over and has settled, the page rests. */
    const alive = () => next < opening.length || !lite || flakes.length + stars.length + rockets.length + flashes.length > 0;

    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      step(dt);
      draw();
      raf = alive() ? requestAnimationFrame(frame) : 0;
    };
    const run = () => {
      if (raf || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : run());
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el?.closest(".twn") || el.closest("a, button, input, select, textarea")) return;
      pop(e.clientX, e.clientY);
      run();
    };

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onClick);
    run();
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onClick);
    };
  }, [held]);

  return <canvas ref={ref} aria-hidden className="twn-sky" />;
}
