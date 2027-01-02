import { Prisma } from ".prisma/client";
import hidden from "./showcase-hidden-ids.json";
import { APP_HIDDEN_IDS } from "./app-hidden";
import { STORAGE_FIRST_CATEGORY, STORAGE_FIRST_IDS } from "./storage-first";
import { SMOKING_CATEGORY } from "./smoking-category";

/**
 * What a showcase never shows (the owner, 2027-01-02: "Smoking, lighter, weapon or revealing photos must never appear
 * in any banner, home row or category picture, in the app or on the website"). A showcase is a place the shop picks
 * products for the customer: the website's hero and homepage draws, Top Ranking, and the app's home feeds, rows, store
 * banners and pages and Start a Business kits, which say so with `view=showcase` in the address (never a header: the
 * answers are cached at the edge by address). Search, a category's own page and a product's page are not showcases and
 * keep every product.
 *
 * The rules:
 * - the ids in showcase-hidden-ids.json and app-hidden-ids.json are never shown;
 * - from Home Office Storage only its checked storage (lib/storage-first.ts): the category holds ashtrays, tattoo
 *   kits and slingshots besides, and "The Storage Room" showed them;
 * - nothing from Smoking Accessories (lib/smoking-category.ts).
 */
export const SHOWCASE_HIDDEN_IDS: ReadonlySet<number> = new Set<number>([...hidden.ids, ...APP_HIDDEN_IDS]);

export function showcaseHiddenIdList(): number[] {
  return [...SHOWCASE_HIDDEN_IDS];
}

const STORAGE_FIRST_SET: ReadonlySet<number> = new Set(STORAGE_FIRST_IDS);

/** Whether a product may be shown in a showcase, by its id and category. */
export function showcaseAllows(row: { id: number; categoryId?: string | null }): boolean {
  if (SHOWCASE_HIDDEN_IDS.has(row.id) || row.categoryId === SMOKING_CATEGORY) return false;
  return row.categoryId !== STORAGE_FIRST_CATEGORY || STORAGE_FIRST_SET.has(row.id);
}

/** Whether this call is for a showcase: `view=showcase` in its address. */
export function isShowcase(params: URLSearchParams): boolean {
  return params.get("view") === "showcase";
}

/**
 * The rules as SQL over a product's `id` and `categoryId` columns (`p."id"`, or a bare `"id"` with `alias` empty).
 */
export function showcaseSql(alias = "p"): Prisma.Sql {
  const col = (c: string) => Prisma.raw(alias ? `${alias}."${c}"` : `"${c}"`);
  return Prisma.sql`(NOT (${col("id")} = ANY(${showcaseHiddenIdList()}::int[]))
    AND ${col("categoryId")} IS DISTINCT FROM ${SMOKING_CATEGORY}
    AND (${col("categoryId")} IS DISTINCT FROM ${STORAGE_FIRST_CATEGORY} OR ${col("id")} = ANY(${STORAGE_FIRST_IDS as number[]}::int[])))`;
}
