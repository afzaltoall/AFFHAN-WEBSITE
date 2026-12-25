/**
 * The homepage's snow at Christmas (the owner, 2026-12-23, over claude.ai's snowfall: "indha maari pana mudiyumaa",
 * then "homepage la panu first", with a picture of it: flakes falling, a deep cap on the box, drifts along the foot
 * of the screen, the pointer melting it). On 2026-12-25, beside claude.ai's again: "snows kammi eruku ... veru
 * search bar la viludhu ... semmaya eruku": more and larger flakes, a cap on every box of the hero, big dunes.
 * HomeSnow loads this once the page has loaded and gone quiet, so none of it is on the way of the first paint, and
 * turns it off (lib/christmas.ts).
 *
 * Three kinds of canvas, none of them taking a press (pointer-events: none):
 *  - the flakes, over the page and under the bar (fixed, z-index 65: over the hero's search, z-index 60, under
 *    the categories panel, 70, and every popup);
 *  - a cap on each ledge: an empty `data-snow-ledge` span laid over a box (the hero's search and its two links,
 *    the categories panel, every product card) holds its canvas, so the cap scrolls with the box at the
 *    compositor's pace; boxes that come later are found every 1.5 s. A canvas over the whole screen, redrawn each
 *    frame, would trail every scroll by a frame;
 *  - the drift along the foot of the screen (fixed, z-index 45, under the floating buttons), which sinks out of
 *    the way as the page is scrolled and rises again at its top.
 * The page is white, so white snow alone would not show: the flakes carry a soft blue-grey shade under them, and
 * what has settled a soft shadow round it, its turned-away sides a shade darker, and a grain.
 *
 * A pointer or a finger on the snow melts it; flakes landing, and time, bring it back.
 */

export type SnowHandle = {
  /** The snow ends: no new flakes, what has settled melts away, then everything made here is gone. */
  stop(): void;
  /** Gone at once. */
  destroy(): void;
};

type Flake = {
  x: number;
  y: number;
  /** How near, 0 (far) to 1 (near): size, speed and brightness follow it. */
  z: number;
  r: number;
  vy: number;
  sway: number;
  swayRate: number;
  phase: number;
  a: number;
  sprite: number;
  /** Settles on what it meets. The farthest pass behind, the soft near ones in front. */
  lands: boolean;
  /** Passes behind what it meets (it is gone there). */
  far: boolean;
};

type Pile = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  grain: CanvasPattern | null;
  /** The span over the ledge; null for the drift along the foot of the screen. */
  ledge: HTMLElement | null;
  /** The ledge's size when it was laid out, to know when to lay it out again. */
  size: string;
  /** The canvas's size in CSS px. */
  w: number;
  h: number;
  /** Columns: how many, how far apart, where the first is (canvas px). */
  n: number;
  step: number;
  x0: number;
  /** Per column: where the snow's underside is (canvas px), the depth it settles to, the most it holds, its depth, when it last melted. */
  under: Float32Array;
  rest: Float32Array;
  most: Float32Array;
  depth: Float32Array;
  melted: Float32Array;
  /** How deep it is at its deepest when settled, for the shading's reach. */
  deep: number;
  dirty: boolean;
  settling: boolean;
  /** The canvas's place on the screen this frame. */
  left: number;
  top: number;
  shown: boolean;
  /** The snow's colour down its depth, made once per layout: made at every draw of every cap it was garbage. */
  fall: CanvasGradient | null;
  /** The silhouette, drawn small: drawn back large it is the soft shadow round the snow. */
  halo: HTMLCanvasElement;
  hctx: CanvasRenderingContext2D;
  /** Growing in: from when, for how long, how far it has come (0 to 1). */
  growAt: number;
  growFor: number;
  grown: number;
  /** When it was last drawn (ms): drawn again at most every 33 ms (the drift every 50), however often snow lands. */
  drawnAt: number;
};

const TAU = Math.PI * 2;
/** The crisp flakes' radii (CSS px), then the two soft near ones'. */
const RADII = [0.95, 1.3, 1.7, 2.15, 2.65, 3.25, 3.95];
const SOFT = [5.2, 6.8];
/** How fast warmth melts snow, px of depth a second. */
const MELT = 150;
/** The ledge's canvas: room either side of the box, above the deepest snow, and below the box's top edge. */
const SIDE = 12;
const HEADROOM = 12;
const OVERLAP = 7;

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function canvasFor(kind: string, style: Record<string, string>): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  c.dataset.snow = kind;
  const s = c.style;
  s.position = "absolute";
  s.pointerEvents = "none";
  s.userSelect = "none";
  for (const [k, v] of Object.entries(style)) s.setProperty(k, v);
  return c;
}

/** One flake, drawn once: white, lit from the upper left, with a soft blue-grey shade under it so it shows on white. */
function flakeSprite(r: number, soft: boolean, dpr: number): HTMLCanvasElement {
  const R = r * dpr;
  const pad = soft ? 2 * dpr : R * 1.3 + 2.4 * dpr;
  const size = Math.ceil((R + pad) * 2);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const m = size / 2;
  if (soft) {
    const shade = g.createRadialGradient(m, m + 0.3 * R, 0, m, m + 0.3 * R, R * 1.18);
    shade.addColorStop(0, "rgba(62,88,122,0.24)");
    shade.addColorStop(0.7, "rgba(62,88,122,0.14)");
    shade.addColorStop(1, "rgba(70,96,128,0)");
    g.fillStyle = shade;
    g.fillRect(0, 0, size, size);
    const body = g.createRadialGradient(m, m, 0, m, m, R);
    body.addColorStop(0, "rgba(255,255,255,0.96)");
    body.addColorStop(0.55, "rgba(255,255,255,0.78)");
    body.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = body;
    g.fillRect(0, 0, size, size);
    return c;
  }
  // A soft shadow under it, never a ring round it: ringed, a large flake read as a soap bubble (2026-12-25).
  g.save();
  g.shadowColor = "rgba(52,78,112,0.5)";
  g.shadowBlur = Math.max(1.2 * dpr, R * 0.95);
  g.shadowOffsetY = R * 0.42;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(m, m, R * 0.94, 0, TAU);
  g.fill();
  g.restore();
  const body = g.createRadialGradient(m - 0.32 * R, m - 0.38 * R, 0, m, m, R);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.62, "#fdfeff");
  body.addColorStop(1, "#d6e2ee");
  g.fillStyle = body;
  g.beginPath();
  g.arc(m, m, R, 0, TAU);
  g.fill();
  return c;
}

/**
 * The settled snow's grain: fine specks, one per device pixel, a few a breath cooler and a few bright (they glint
 * where the snow is shaded). Any stronger and the snow reads as grey gravel on the white page.
 */
function grainTile(): HTMLCanvasElement {
  const size = 96;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random();
    if (v < 0.3) {
      d[i] = 92;
      d[i + 1] = 116;
      d[i + 2] = 146;
      d[i + 3] = Math.round((0.3 - v) * 55);
    } else if (v > 0.9) {
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round((v - 0.9) * 2000);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** A smooth wave, -1 to 1, a different one each time. */
function waves(count: number): (u: number) => number {
  const parts = Array.from({ length: count }, (_, k) => ({
    f: (k + 1) * (1.1 + Math.random() * 0.9),
    p: Math.random() * TAU,
    a: 1 / (k + 1),
  }));
  const total = parts.reduce((s, q) => s + q.a, 0);
  return (u) => parts.reduce((s, q) => s + q.a * Math.sin(TAU * q.f * u + q.p), 0) / total;
}

export function startSnow({ phone }: { phone: boolean }): SnowHandle {
  const nothing: SnowHandle = { stop() {}, destroy() {} };
  const flakesCanvas = canvasFor("flakes", { position: "fixed", left: "0", top: "0", width: "100%", height: "100%", "z-index": "65" });
  const fctx = flakesCanvas.getContext("2d");
  if (!fctx) return nothing;
  document.body.appendChild(flakesCanvas);

  // The flakes are soft dots: drawn at 1.25 px a CSS px on a computer they look the same and cost a third less.
  const fdpr = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 1.25);
  const pdpr = Math.min(window.devicePixelRatio || 1, 2);
  const sprites = [...RADII.map((r) => flakeSprite(r, false, fdpr)), ...SOFT.map((r) => flakeSprite(r, true, fdpr))];
  const grain = grainTile();

  let vw = 0;
  let vh = 0;
  const measure = () => {
    const b = flakesCanvas.getBoundingClientRect();
    vw = Math.max(1, Math.round(b.width));
    vh = Math.max(1, Math.round(b.height));
    flakesCanvas.width = Math.round(vw * fdpr);
    flakesCanvas.height = Math.round(vh * fdpr);
  };
  measure();

  // ---- the flakes
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4;
  const count = () => {
    const n = phone ? (vw * vh) / 4400 : (vw * vh) / 4600;
    const [lo, hi] = phone ? [56, lowEnd ? 84 : 118] : [150, lowEnd ? 230 : 340];
    return Math.round(Math.min(hi, Math.max(lo, n)));
  };
  const flakes: Flake[] = [];
  const spawn = (f: Flake, anywhere: boolean) => {
    const soft = Math.random() < 0.07;
    if (soft) {
      const k = Math.random() < 0.5 ? 0 : 1;
      f.z = 0.93 + Math.random() * 0.07;
      f.r = SOFT[k];
      f.sprite = RADII.length + k;
      f.vy = 64 + Math.random() * 26;
      f.a = 0.62;
    } else {
      const z = Math.pow(Math.random(), 1.12) * 0.9;
      let k = 0;
      const want = 0.95 + z * 3.3;
      while (k < RADII.length - 1 && RADII[k + 1] <= want) k++;
      f.z = z;
      f.r = RADII[k];
      f.sprite = k;
      f.vy = 18 + z * 48 + Math.random() * 8;
      f.a = 0.64 + z * 0.36;
    }
    f.sway = 3 + f.z * 13 + Math.random() * 4;
    f.swayRate = 0.5 + Math.random() * 0.7;
    f.phase = Math.random() * TAU;
    f.far = f.z < 0.14;
    f.lands = !soft && !f.far;
    f.x = Math.random() * (vw + 60) - 30;
    f.y = anywhere ? Math.random() * (vh + 30) - 30 : -f.r * 2 - Math.random() * 50;
  };
  const fill = () => {
    const want = count();
    while (flakes.length < want) {
      const f = {} as Flake;
      spawn(f, true);
      flakes.push(f);
    }
    if (flakes.length > want) flakes.length = want;
  };
  fill();

  // ---- what settles
  const piles: Pile[] = [];
  const pileFor = (canvas: HTMLCanvasElement, ledge: HTMLElement | null): Pile | null => {
    const ctx = canvas.getContext("2d");
    const halo = document.createElement("canvas");
    const hctx = halo.getContext("2d");
    if (!ctx || !hctx) return null;
    const empty = new Float32Array(0);
    return {
      canvas,
      ctx,
      grain: null,
      ledge,
      size: "",
      w: 0,
      h: 0,
      n: 0,
      step: 3,
      x0: 0,
      under: empty,
      rest: empty,
      most: empty,
      depth: empty,
      melted: empty,
      deep: 0,
      dirty: true,
      settling: false,
      left: 0,
      top: 0,
      shown: false,
      fall: null,
      halo,
      hctx,
      growAt: 0,
      growFor: 1,
      grown: 0,
      drawnAt: -1e9,
    };
  };
  const sizeCanvas = (p: Pile, w: number, h: number) => {
    p.w = w;
    p.h = h;
    p.canvas.width = Math.ceil(w * pdpr);
    p.canvas.height = Math.ceil(h * pdpr);
    p.canvas.style.width = `${w}px`;
    p.canvas.style.height = `${h}px`;
    p.grain = p.ctx.createPattern(grain, "repeat");
    p.fall = null;
    p.grain?.setTransform(new DOMMatrix([1 / pdpr, 0, 0, 1 / pdpr, 0, 0]));
    p.halo.width = Math.ceil(w / 5) + 4;
    p.halo.height = Math.ceil(h / 5) + 4;
  };
  const columns = (p: Pile, n: number) => {
    p.n = n;
    p.under = new Float32Array(n);
    p.rest = new Float32Array(n);
    p.most = new Float32Array(n);
    p.depth = new Float32Array(n);
    p.melted = new Float32Array(n).fill(-99);
  };

  // A cap on a box: deep in the middle, its ends rounded like a pillow's, a few soft mounds along its top.
  const layLedge = (p: Pile) => {
    const el = p.ledge as HTMLElement;
    const bw = el.offsetWidth;
    const bh = el.offsetHeight;
    p.size = `${bw}x${bh}`;
    if (bw < 40 || bh < 10) {
      p.n = 0;
      return;
    }
    const deepest = Number(el.dataset.snowMax) || 20;
    const radius = Math.min(bh / 2, Number(el.dataset.snowRadius) || bh / 2);
    sizeCanvas(p, bw + SIDE * 2, deepest + HEADROOM + OVERLAP);
    p.canvas.style.left = `${-SIDE}px`;
    p.canvas.style.bottom = `calc(100% - ${OVERLAP}px)`;
    p.step = 3;
    const span = bw - 2;
    columns(p, Math.floor(span / p.step) + 1);
    p.x0 = SIDE + 1;
    const boxTop = p.h - OVERLAP;
    const end = Math.min(30, bw * 0.09);
    const wave = waves(3);
    for (let i = 0; i < p.n; i++) {
      const x = 1 + i * p.step;
      // where the box's top is under it: flat, then down its rounded ends (as far as snow would cling)
      const fromEnd = Math.min(x, bw - x);
      const dip = fromEnd < radius ? radius - Math.sqrt(Math.max(0, radius * radius - (radius - fromEnd) ** 2)) : 0;
      p.under[i] = boxTop + 0.5 + Math.min(dip, 6);
      const d = Math.min(fromEnd - 1, end) / end;
      const pillow = Math.sqrt(Math.max(0, 1 - (1 - d) ** 2));
      p.rest[i] = deepest * pillow * (0.72 + 0.28 * wave(x / Math.min(bw, 240)));
      p.most[i] = Math.min(deepest * 1.12, p.rest[i] * 1.1 + 1.5 * pillow);
    }
    p.deep = deepest;
  };

  // The drift along the foot of the screen in big rolling dunes, as claude.ai's (the owner, 2026-12-25: "claude chat
  // paaru nala eurku semmaya eruku"): high at the sides, a valley in the middle where the page is read, hills between.
  // It covers the foot of the products in view, so it sinks away the moment the page moves (`sink`); a uniform band
  // this deep read as a wall (2026-12-23), so its depth swings between hill and valley.
  const layGround = (p: Pile) => {
    const deepest = phone ? Math.min(58, Math.max(34, vh * 0.066)) : Math.min(126, Math.max(72, vh * 0.12));
    sizeCanvas(p, vw, Math.ceil(deepest * 1.16 + HEADROOM));
    p.step = 4;
    columns(p, Math.ceil(vw / p.step) + 1);
    p.x0 = 0;
    const wave = waves(4);
    for (let i = 0; i < p.n; i++) {
      const u = (i * p.step) / vw;
      const sides = 0.24 + 0.76 * Math.pow(Math.abs(2 * u - 1), 1.6);
      p.under[i] = p.h + 1;
      p.rest[i] = deepest * Math.min(1, Math.max(0.15, sides * (0.64 + 0.36 * wave(u * 1.3))));
      p.most[i] = Math.min(deepest * 1.12, p.rest[i] * 1.12 + 2);
    }
    p.deep = deepest;
    p.size = `${vw}x${vh}`;
  };

  const start = performance.now();
  // A cap on every ledge: the hero's search and its two links, the categories panel, each product card. Snow on the
  // search alone read as too little (the owner, 2026-12-25: "veru search bar la viludhu").
  const addLedge = (el: HTMLElement, at: number, grow: number) => {
    const c = canvasFor("ledge", {});
    const p = pileFor(c, el);
    if (!p) return;
    el.appendChild(c);
    layLedge(p);
    p.growAt = at;
    p.growFor = grow;
    piles.push(p);
  };
  // Only the boxes on or near the screen get their cap at once; the rest as the page comes to them (looked for every
  // half second), so the snow never makes sixty canvases in one go.
  const near = (el: HTMLElement) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.bottom > -vh * 0.5 && b.top < vh * 1.8;
  };
  // Even those three a frame, never all in one: thirty canvases made in one frame were a long task.
  const pending = new Set<HTMLElement>(document.querySelectorAll<HTMLElement>("[data-snow-ledge]"));
  // Boxes that come later (more products) get theirs as they come, and those taken away lose theirs.
  let scanned = 0;
  let looked = -1;
  let found = true;
  const rescan = () => {
    for (let k = piles.length - 1; k >= 0; k--) {
      const p = piles[k];
      if (p.ledge && !p.ledge.isConnected) {
        p.canvas.remove();
        piles.splice(k, 1);
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>("[data-snow-ledge]")) {
      if (!pending.has(el) && !piles.some((p) => p.ledge === el)) pending.add(el);
    }
  };
  const lookAround = (t: number) => {
    let made = 0;
    for (const el of pending) {
      if (!el.isConnected) pending.delete(el);
      else if (made < 3 && near(el)) {
        pending.delete(el);
        addLedge(el, Math.max(0.35, t), t < 3 ? 2.2 : 1.6);
        made++;
      }
    }
    return made > 0;
  };
  const groundCanvas = canvasFor("ground", {
    position: "fixed",
    left: "0",
    bottom: phone ? "var(--phone-bottom, 0px)" : "0",
    "z-index": "45",
    "will-change": "transform",
  });
  const ground = pileFor(groundCanvas, null);
  if (ground) {
    document.body.appendChild(groundCanvas);
    layGround(ground);
    ground.growAt = 0;
    ground.growFor = 2.8;
    piles.push(ground);
  }

  // ---- the paths
  const surface = (g: CanvasRenderingContext2D, p: Pile, dx: number, dy: number) => {
    const { n, step, x0, under, depth } = p;
    g.moveTo(x0 + dx, under[0] - depth[0] + dy);
    for (let i = 1; i < n - 1; i++) {
      const x = x0 + i * step + dx;
      const y = under[i] - depth[i] + dy;
      g.quadraticCurveTo(x, y, x + step / 2, (y + under[i + 1] - depth[i + 1] + dy) / 2);
    }
    g.lineTo(x0 + (n - 1) * step + dx, under[n - 1] - depth[n - 1] + dy);
  };
  const body = (g: CanvasRenderingContext2D, p: Pile, dx: number, dy: number) => {
    g.beginPath();
    surface(g, p, dx, dy);
    for (let i = p.n - 1; i >= 0; i--) g.lineTo(p.x0 + i * p.step + dx, p.under[i] + dy);
    g.closePath();
  };

  const draw = (p: Pile) => {
    const { ctx } = p;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
    let low = -Infinity;
    let any = false;
    for (let i = 0; i < p.n; i++) {
      if (p.depth[i] > 0.25) any = true;
      low = Math.max(low, p.under[i]);
    }
    if (!any) return;
    ctx.setTransform(pdpr, 0, 0, pdpr, 0, 0);

    // The snow: white where the sky lights it, cooling only near its foot.
    body(ctx, p, 0, 0);
    if (!p.fall) {
      const fall = ctx.createLinearGradient(0, low - p.deep * 1.12, 0, low);
      fall.addColorStop(0, "#ffffff");
      fall.addColorStop(0.35, "#ffffff");
      fall.addColorStop(0.75, "#edf2f8");
      fall.addColorStop(1, "#d9e4ef");
      p.fall = fall;
    }
    ctx.fillStyle = p.fall;
    ctx.fill();

    // The light from the upper left: its top stays bright, the face under it a breath cooler. One faint step: three
    // stronger ones (2026-12-23's first look) turned the cap into a grey slab with a white rim.
    ctx.globalCompositeOperation = "source-atop";
    const k = Math.min(1.6, Math.max(0.45, p.deep / 40));
    body(ctx, p, 2.5 * k, 1.8 * k);
    ctx.fillStyle = "rgba(120,146,176,0.09)";
    ctx.fill();
    if (p.grain) {
      ctx.fillStyle = p.grain;
      ctx.fillRect(0, 0, p.w, p.h);
    }
    // A bright edge along its top.
    ctx.beginPath();
    surface(ctx, p, 0, 1);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.stroke();

    // Behind it: a fine edge along its top, which is what keeps white snow apart from a white page (half of the
    // line, outside the snow, shows) ...
    ctx.globalCompositeOperation = "destination-over";
    ctx.beginPath();
    surface(ctx, p, 0, 0);
    ctx.strokeStyle = "rgba(52,76,106,0.17)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // ... and on a box, the shade it casts on the box's top.
    if (p.ledge) {
      ctx.beginPath();
      for (let i = 0; i < p.n; i++) {
        const x = p.x0 + i * p.step;
        if (i === 0) ctx.moveTo(x, p.under[i] + 1.2);
        else ctx.lineTo(x, p.under[i] + 1.2);
      }
      ctx.strokeStyle = "rgba(36,58,86,0.2)";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = "rgba(36,58,86,0.07)";
      ctx.lineWidth = 7;
      ctx.stroke();
    }
    // And all round it, the soft shadow that shows its shape against a white page.
    const h = p.hctx;
    h.setTransform(1, 0, 0, 1, 0, 0);
    h.clearRect(0, 0, p.halo.width, p.halo.height);
    h.setTransform(1 / 5, 0, 0, 1 / 5, 2, 2);
    body(h, p, 0, 0);
    h.fillStyle = "rgb(44,66,94)";
    h.fill();
    h.beginPath();
    surface(h, p, 0, 0);
    h.strokeStyle = "rgb(44,66,94)";
    h.lineWidth = 5;
    h.stroke();
    ctx.globalAlpha = 0.18;
    ctx.imageSmoothingEnabled = true;
    // Low is enough for a shadow this soft, and costs a fraction of high on a machine drawing without a GPU.
    ctx.imageSmoothingQuality = "low";
    ctx.drawImage(p.halo, -10, -9, p.halo.width * 5, p.halo.height * 5);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  // ---- the pointer
  const pointer = { x: 0, y: 0, on: false, touch: false };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.on = true;
    pointer.touch = false;
  };
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) {
      pointer.on = false;
      return;
    }
    pointer.x = t.clientX;
    pointer.y = t.clientY;
    pointer.on = true;
    pointer.touch = true;
  };
  const onLeave = () => {
    pointer.on = false;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });
  window.addEventListener("touchstart", onTouch, { passive: true });
  window.addEventListener("touchmove", onTouch, { passive: true });
  window.addEventListener("touchend", onTouch, { passive: true });
  window.addEventListener("touchcancel", onLeave, { passive: true });
  document.documentElement.addEventListener("mouseleave", onLeave);

  const melt = (p: Pile, dt: number, now: number) => {
    const R = pointer.touch ? 30 : 36;
    const lx = pointer.x - p.left;
    const ly = pointer.y - p.top;
    if (lx < p.x0 - R || lx > p.x0 + (p.n - 1) * p.step + R || ly + R < 0 || ly - R > p.h + 8) return;
    const i0 = Math.max(0, Math.ceil((lx - R - p.x0) / p.step));
    const i1 = Math.min(p.n - 1, Math.floor((lx + R - p.x0) / p.step));
    for (let i = i0; i <= i1; i++) {
      const dx = p.x0 + i * p.step - lx;
      const s = Math.sqrt(Math.max(0, R * R - dx * dx));
      const top = p.under[i] - p.depth[i];
      if (ly + s <= top || ly - s >= p.under[i]) continue;
      const keep = Math.max(0, p.under[i] - (ly + s));
      if (p.depth[i] <= keep) continue;
      p.depth[i] = Math.max(keep, p.depth[i] - MELT * dt * (0.4 + (0.6 * s) / R));
      p.melted[i] = now;
      p.dirty = p.settling = true;
    }
  };

  // Snow does not stand in walls: what is steeper than it holds slides down to its neighbour.
  const settle = (p: Pile) => {
    const { depth, most, n } = p;
    const steepest = p.step * 0.95;
    let moved = false;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < n - 1; k++) {
        const i = pass === 0 ? k : n - 2 - k;
        const d = depth[i] - depth[i + 1];
        if (d > steepest) {
          const m = Math.min((d - steepest) / 2, most[i + 1] - depth[i + 1]);
          if (m > 0.01) {
            depth[i] -= m;
            depth[i + 1] += m;
            moved = true;
          }
        } else if (-d > steepest) {
          const m = Math.min((-d - steepest) / 2, most[i] - depth[i]);
          if (m > 0.01) {
            depth[i + 1] -= m;
            depth[i] += m;
            moved = true;
          }
        }
      }
    }
    if (moved) p.dirty = true;
    else p.settling = false;
  };

  // Melted snow comes back: slowly, and not while it is still being melted.
  const regrow = (p: Pile, dt: number, now: number) => {
    for (let i = 0; i < p.n; i++) {
      const d = p.depth[i];
      const r = p.rest[i];
      if (d >= r - 0.02 || now - p.melted[i] < 1.4) continue;
      p.depth[i] = Math.min(r, d + Math.max(((r - d) * dt) / 9, 0.8 * dt));
      p.dirty = true;
    }
  };

  const deposit = (p: Pile, i: number, r: number) => {
    const amount = 0.55 + r * 0.42;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j < 0 || j >= p.n) continue;
      const share = k === 0 ? 1 : Math.abs(k) === 1 ? 0.62 : 0.24;
      p.depth[j] = Math.min(p.most[j], p.depth[j] + amount * share);
    }
    p.dirty = p.settling = true;
  };

  /** Whether the flake, which was at `before`, has reached snow or a ledge this frame (and settled there or gone behind it). */
  const meets = (f: Flake, before: number): boolean => {
    for (const p of piles) {
      if (!p.shown || p.n < 2) continue;
      const lx = f.x - p.left - p.x0;
      if (lx < 0 || lx > (p.n - 1) * p.step) continue;
      const i = Math.round(lx / p.step);
      const top = p.top + p.under[i] - p.depth[i];
      const foot = f.y + f.r * 0.5;
      if (foot < top) continue;
      // Crossed it this frame, or below the drift's top, which a flake is never seen through.
      if (before + f.r * 0.5 < top + 3 || !p.ledge) {
        if (f.lands && !ending && p.grown >= 1) deposit(p, i, f.r);
        return true;
      }
    }
    return false;
  };

  // ---- the frame
  let ending = false;
  let alpha = 0;
  let last = start;
  let regrowClock = 0;
  let raf = 0;
  let sink = -1;
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000));
    last = ms;
    const t = (ms - start) / 1000;

    if (!ending && t - scanned > 1.5) {
      scanned = t;
      rescan();
    }
    // While it keeps finding boxes near the screen it looks every frame, then every half second.
    if (!ending && pending.size && (found || t - looked > 0.5)) {
      looked = t;
      found = lookAround(t);
    }

    // Where everything is now.
    if (ground) {
      const s = ending ? sink : Math.min(ground.h + 12, Math.max(0, window.scrollY * 1.15));
      if (s !== sink) {
        sink = s;
        ground.canvas.style.transform = `translate3d(0,${s.toFixed(1)}px,0)`;
      }
      const b = ground.canvas.getBoundingClientRect();
      ground.left = b.left;
      ground.top = b.top;
      ground.shown = sink < ground.h;
    }
    for (const p of piles) {
      if (!p.ledge) continue;
      const b = p.ledge.getBoundingClientRect();
      if (`${p.ledge.offsetWidth}x${p.ledge.offsetHeight}` !== p.size) {
        layLedge(p);
        p.depth.set(p.rest.map((r) => r * p.grown));
        p.dirty = true;
      }
      p.left = b.left - SIDE;
      p.top = b.top + OVERLAP - p.h;
      p.shown = p.n > 1 && b.width > 0 && b.bottom > -40 && b.top < vh + 40;
    }

    // What has settled. Its drawing has a budget of 6 ms a frame: what is left is drawn the next (as the caps grow in,
    // fifteen of them drawn in one frame made a long task).
    const drawFrom = performance.now();
    regrowClock += dt;
    const regrowing = regrowClock >= 1 / 15;
    for (const p of piles) {
      if (p.n < 2) continue;
      if (ending) {
        for (let i = 0; i < p.n; i++) p.depth[i] = Math.max(0, p.depth[i] - Math.max(p.depth[i] * 2.6 * dt, 18 * dt));
        p.dirty = true;
      } else {
        if (p.grown < 1) {
          const g = ease((t - p.growAt) / p.growFor);
          if (g > p.grown) {
            for (let i = 0; i < p.n; i++) p.depth[i] = Math.min(p.most[i], p.depth[i] + p.rest[i] * (g - p.grown));
            p.grown = g;
            p.dirty = true;
          }
        }
        if (pointer.on && p.shown) melt(p, dt, t);
        if (regrowing && p.grown >= 1) regrow(p, regrowClock, t);
        if (p.settling) settle(p);
      }
      const every = p.grown < 1 ? 66 : p.ledge ? 33 : 50;
      if (p.dirty && (p.shown || ending) && (ending || ms - p.drawnAt >= every) && performance.now() - drawFrom < 6) {
        p.dirty = false;
        p.drawnAt = ms;
        draw(p);
      }
    }
    if (regrowing) regrowClock = 0;

    // The flakes.
    const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
    const want = ending ? 0 : typing ? 0.3 : 1;
    alpha += (want - alpha) * Math.min(1, dt * (ending ? 3 : t < 2 ? 1.6 : 2.5));
    const wind = 9 * Math.sin(t * 0.13) + 5 * Math.sin(t * 0.051 + 1.7);
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, flakesCanvas.width, flakesCanvas.height);
    fctx.setTransform(fdpr, 0, 0, fdpr, 0, 0);
    for (const f of flakes) {
      const before = f.y;
      f.y += f.vy * dt;
      f.x += (wind * (0.35 + 0.65 * f.z) + f.sway * f.swayRate * Math.cos(f.phase + t * f.swayRate)) * dt;
      if (f.x < -30) f.x += vw + 60;
      else if (f.x > vw + 30) f.x -= vw + 60;
      if (f.y - f.r > vh + 4 || (!f.lands && !f.far ? false : meets(f, before))) {
        spawn(f, false);
        continue;
      }
      const s = sprites[f.sprite];
      const size = s.width / fdpr;
      fctx.globalAlpha = f.a * alpha;
      fctx.drawImage(s, f.x - size / 2, f.y - size / 2, size, size);
    }
    fctx.globalAlpha = 1;

    if (ending && alpha < 0.02 && piles.every((p) => p.depth.every((d) => d < 0.25))) destroy();
  };

  let resizeTimer = 0;
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      measure();
      fill();
      if (ground) {
        const grown = ground.grown;
        layGround(ground);
        ground.depth.set(ground.rest.map((r) => r * grown));
        ground.dirty = true;
      }
      for (const p of piles) p.dirty = true;
    }, 120);
  };
  window.addEventListener("resize", onResize);

  let gone = false;
  function destroy() {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(resizeTimer);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("pointerdown", onPointer);
    window.removeEventListener("touchstart", onTouch);
    window.removeEventListener("touchmove", onTouch);
    window.removeEventListener("touchend", onTouch);
    window.removeEventListener("touchcancel", onLeave);
    document.documentElement.removeEventListener("mouseleave", onLeave);
    flakesCanvas.remove();
    for (const p of piles) p.canvas.remove();
  }

  raf = requestAnimationFrame(frame);
  return {
    stop() {
      ending = true;
    },
    destroy,
  };
}
