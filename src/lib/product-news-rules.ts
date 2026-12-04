/**
 * Product suggestions in the app's notifications (the owner, 2026-12-04: "products ... in notifications", "what they
 * searched and looked at ... related categories and products"), the rules kept apart from the sending
 * (lib/server/product-news.ts) so they can be tested as they are.
 *
 * Matched to each customer: the categories of the products they opened (a search included: what they open from it),
 * saved and asked about. A request weighs most, then a save, then a look, and a look counts less as it ages. A
 * customer with none of those gets a popular product (the homepage's pool). At most one every two days when matched,
 * three when popular (the owner chose "every 2–3 days"). Never a product they have opened, saved, asked about or been
 * sent before, never one the catalogue hides, never a price. What they type in the search box is not used: it stays
 * on their phone, as the Privacy Policy says.
 */

/** Two days, less a margin for the daily run's own drift. */
export const MATCHED_GAP_HOURS = 46;
/** Three days, less the same margin. */
export const POPULAR_GAP_HOURS = 70;
/** How long a sent suggestion is remembered (never the same product twice within it). */
export const NOTICE_KEEP_DAYS = 180;
/** Looks older than this no longer count. */
export const SIGNAL_DAYS = 60;
/** A look's weight halves every this many days. */
export const HALF_LIFE_DAYS = 14;

export const WEIGHT = { asked: 3, saved: 2, viewed: 1 } as const;

export const NEWS_TITLE_MAX = 65;
export const NEWS_BODY_MAX = 120;

/** One thing a customer did with a product: the product's category, how much it weighs, and how many days ago. */
export interface Signal {
  categoryId: string | null;
  weight: number;
  ageDays: number;
}

/** Categories by how much they say about the customer, the most first; ties by id, so a run is repeatable. */
export function rankCategories(signals: readonly Signal[], top = 3): string[] {
  const score = new Map<string, number>();
  for (const s of signals) {
    if (!s.categoryId || !(s.weight > 0)) continue;
    const decay = Math.pow(0.5, Math.max(0, s.ageDays) / HALF_LIFE_DAYS);
    score.set(s.categoryId, (score.get(s.categoryId) ?? 0) + s.weight * decay);
  }
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, top)
    .map(([id]) => id);
}

/** Whether a customer is due a suggestion: their last one (null: never) is older than the gap for this kind. */
export function isDue(lastSentAt: Date | null, matched: boolean, now: Date): boolean {
  if (!lastSentAt) return true;
  const gapMs = (matched ? MATCHED_GAP_HOURS : POPULAR_GAP_HOURS) * 3_600_000;
  return now.getTime() - lastSentAt.getTime() >= gapMs;
}

/** The ranked categories in the order to try: the last suggestion's category last, so they take turns. */
export function categoryOrder(ranked: readonly string[], lastCategoryId: string | null): string[] {
  if (!lastCategoryId || ranked.length < 2 || !ranked.includes(lastCategoryId)) return [...ranked];
  return [...ranked.filter((c) => c !== lastCategoryId), lastCategoryId];
}

/** The notification's words: the category it was picked from (or "Popular on AFFHAN"), then the product's name. */
export function productNewsText(input: { productName: string; categoryName: string | null; matched: boolean }): { title: string; body: string } {
  const category = input.categoryName?.replace(/\s+/g, " ").trim();
  const title = input.matched && category ? `Picked for you in ${category}` : "Popular on AFFHAN";
  const name = input.productName.replace(/\s+/g, " ").trim() || "A product you may like";
  return { title: clip(title, NEWS_TITLE_MAX), body: clip(name, NEWS_BODY_MAX) };
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
