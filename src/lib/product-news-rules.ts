/**
 * Product suggestions in the app's notifications, the rules kept apart from the sending (lib/server/product-news.ts)
 * so they can be tested as they are.
 *
 * 2026-12-04 (the owner: "products ... in notifications", "what they searched and looked at ... related categories and
 * products"): one product from the categories of what a customer opened, saved or asked about, every two days.
 *
 * 2026-12-17 (the owner, over a welding clamp and table-tennis glue sent as "Sports Accessories": "romba weak ...
 * catgeoy products different similar all mixed up trending products user partha products pakadha products avanga most
 * ta virumbura products ... per day 3 or 4"): up to four a day, at four times (SLOTS_IST), each of a kind in turn:
 *
 *   similar   a product like one they opened, saved or asked about: its own category (then the categories beside it),
 *             the most words of its name in common, never the same product under another id;
 *   liked     any good product from the categories they care about most, the categories taking turns;
 *   trending  what customers are opening and asking about across the app and the website these two weeks (counts
 *             only, never who), else the homepage's popular products;
 *   discover  a popular product from a category they have never looked at.
 *
 * A customer with nothing to go on gets trending and discover. Never a product they have opened, saved, asked about or
 * been sent, nor one named the same; never the category of either of the last two, while another kind can give one.
 * What they type in the search box is not used (it stays on their phone, as the Privacy Policy says): a search counts
 * through the products they open from it.
 */

export type NewsKind = "similar" | "liked" | "trending" | "discover";

/** When the day's suggestions go, in India: 10:00, 13:00, 17:00, 20:00 (vercel.json runs the cron at these). */
export const SLOTS_IST = ["10:00", "13:00", "17:00", "20:00"] as const;
export const PER_DAY = SLOTS_IST.length;
/** Never two closer than this (a slot's run repeated, or two at once). */
export const MIN_GAP_MINUTES = 150;
/** How long a sent suggestion is remembered (never the same product twice within it). */
export const NOTICE_KEEP_DAYS = 180;
/** Looks older than this no longer count. */
export const SIGNAL_DAYS = 60;
/** A look's weight halves every this many days. */
export const HALF_LIFE_DAYS = 14;
/** "Trending": what everyone opened and asked about in this many days. */
export const TRENDING_DAYS = 14;
/** A suggestion not delivered within this long is dropped, so it never arrives at night or out of turn. */
export const NEWS_TTL_SECONDS = 3 * 3600;

export const WEIGHT = { asked: 3, saved: 2, viewed: 1 } as const;

export const NEWS_TITLE_MAX = 65;
export const NEWS_BODY_MAX = 120;

/** One thing a customer did with a product: the product, its category, how much it weighs, and how many days ago. */
export interface Signal {
  productId?: number;
  name?: string;
  categoryId: string | null;
  weight: number;
  ageDays: number;
  how?: "viewed" | "saved" | "asked";
}

const decayed = (s: Signal) => s.weight * Math.pow(0.5, Math.max(0, s.ageDays) / HALF_LIFE_DAYS);

/** Categories by how much they say about the customer, the most first; ties by id, so a run is repeatable. */
export function rankCategories(signals: readonly Signal[], top = 3): string[] {
  const score = new Map<string, number>();
  for (const s of signals) {
    if (!s.categoryId || !(s.weight > 0)) continue;
    score.set(s.categoryId, (score.get(s.categoryId) ?? 0) + decayed(s));
  }
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, top)
    .map(([id]) => id);
}

/** The products to find "similar" ones for, the strongest and newest first, each product once. */
export function seedProducts(signals: readonly Signal[], top = 6): Signal[] {
  const best = new Map<number, Signal & { score: number }>();
  for (const s of signals) {
    if (s.productId == null || !s.name || !s.categoryId) continue;
    const score = decayed(s);
    const had = best.get(s.productId);
    if (!had || score > had.score) best.set(s.productId, { ...s, score: (had?.score ?? 0) + score });
    else had.score += score;
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.productId! - b.productId!).slice(0, top);
}

/** The day in India (YYYY-MM-DD) for a moment. */
export function istDay(at: Date): string {
  return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * Whether a customer is due one now: fewer than PER_DAY today (India's day) and none within MIN_GAP_MINUTES.
 * `sentAt` is their suggestions, any order.
 */
export function isDue(sentAt: readonly Date[], now: Date): boolean {
  const today = istDay(now);
  let todays = 0;
  for (const at of sentAt) {
    if (now.getTime() - at.getTime() < MIN_GAP_MINUTES * 60_000) return false;
    if (istDay(at) === today) todays++;
  }
  return todays < PER_DAY;
}

/**
 * The kinds to try, in order, for a customer's next suggestion. `count` is how many they have been sent (so the kinds
 * take turns, and a different kind falls on each time of day from one day to the next). With nothing to go on, only
 * trending and discover.
 */
export function kindOrder(count: number, hasSignals: boolean): NewsKind[] {
  const all: NewsKind[] = hasSignals ? ["similar", "trending", "liked", "discover"] : ["trending", "discover"];
  // Four a day: a day's four are each a different kind, and the next day's start one further on.
  const first = (count + Math.floor(count / PER_DAY)) % all.length;
  return [...all.slice(first), ...all.slice(0, first)];
}

/** The ranked categories in the order to try: the last suggestions' categories last, so they take turns. */
export function categoryOrder(ranked: readonly string[], recent: readonly (string | null)[]): string[] {
  const last = recent.filter((c): c is string => !!c);
  if (!last.length || ranked.length < 2) return [...ranked];
  return [...ranked.filter((c) => !last.includes(c)), ...ranked.filter((c) => last.includes(c))];
}

const STOP = new Set(
  (
    "the and for with from new hot sale high quality style fashion women's men's womens mens ladies lady unisex " +
    "pcs set piece pieces product products size sizes color colour colors multi type types simple casual cute plus " +
    "2020 2021 2022 2023 2024 2025 2026 summer winter autumn spring free shipping best popular trendy european american " +
    "korean version cross border wish amazon ebay temu foreign trade wholesale"
  ).split(" "),
);

/** The words of a product's name that say what it is: lower case, no filler, at most eight, the first kept first. */
export function nameKeywords(name: string, max = 8): string[] {
  const out: string[] = [];
  for (const raw of name.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOP.has(raw) || /^\d+$/.test(raw) || out.includes(raw)) continue;
    out.push(raw);
    if (out.length >= max) break;
  }
  return out;
}

/** A name with its case, spacing and punctuation set aside: two products with the same one are the same product. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}

/** How many of a seed's keywords a "similar" product must share: two, or one when the seed has only one or two. */
export function minShared(keywords: readonly string[]): number {
  return keywords.length >= 3 ? 2 : 1;
}

/**
 * Whether a name reads well in a notification: English letters (the catalogue carries some German and Chinese names),
 * long enough to say what it is, short enough not to be a list of keywords.
 */
export function readableName(name: string): boolean {
  const text = name.split(/\s+/).join(" ").trim();
  if (text.length < 12 || text.length > 160) return false;
  const letters = text.replace(/[^\p{L}]/gu, "");
  const plain = letters.replace(/[^A-Za-z]/g, "");
  return letters.length > 0 && plain.length === letters.length;
}

/** The notification's words for each kind; never a price. */
export function productNewsText(input: {
  productName: string;
  categoryName: string | null;
  kind: NewsKind;
  how?: Signal["how"];
}): { title: string; body: string } {
  const category = input.categoryName?.replace(/\s+/g, " ").trim() || null;
  let title: string;
  if (input.kind === "similar") {
    title = input.how === "asked" ? "Similar to what you asked about" : input.how === "saved" ? "Similar to what you saved" : "Similar to what you viewed";
  } else if (input.kind === "liked") {
    title = category ? `Picked for you in ${category}` : "Picked for you";
  } else if (input.kind === "discover") {
    title = category ? `Discover ${category}` : "Something new on AFFHAN";
  } else {
    title = "Trending on AFFHAN";
  }
  const name = input.productName.replace(/\s+/g, " ").trim() || "A product you may like";
  return { title: clip(title, NEWS_TITLE_MAX), body: clip(name, NEWS_BODY_MAX) };
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
