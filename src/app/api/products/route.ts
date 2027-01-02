import { NextResponse } from "next/server";
import { Prisma } from ".prisma/client";
import { prisma } from "../../../lib/prisma";
import { parseQuery, buildFuzzyWhere, buildFuzzyOrderBy } from "@/lib/search";
import { primaryLeaves, resolveSearch, searchColourWhere, searchKindWhere, searchLooseWhere, searchScore, searchTextWhere, searchWhere, type ResolvedSearch } from "@/lib/searchServer";
import { categoryLabel } from "@/lib/searchIntent";
import { blockedCategoryIdSet, blockedProductIdList } from "@/lib/moderation";
import { MODERATION_SENSITIVE_CACHE_CONTROL } from "@/lib/cacheTags";
import { STORAGE_FIRST_CATEGORY, STORAGE_FIRST_IDS } from "@/lib/storage-first";
import { appHiddenIdList, forClient, isAppClient } from "@/lib/app-hidden";
import { isShowcase, showcaseSql } from "@/lib/showcase";
import { SMOKING_CATEGORY } from "@/lib/smoking-category";

import { HeroProduct, MappedProduct, CategoryLite, getCachedProductCount, getCachedCategoryProductCount, getCachedAllCategories, getHeroFeed } from "@/lib/products";

// Newest-first rows for a set of category ids, one index scan per category.
//
// The obvious query — `WHERE categoryId IN (...) ORDER BY id DESC LIMIT n` —
// is a trap at this table size. Postgres costs a backward walk of Product_pkey
// at ~23 for a LIMIT 4 (it assumes matches are spread evenly through the id
// range) and picks it over any categoryId index. But a category's products were
// all synced together, so they sit in one narrow id band, usually nowhere near
// the newest ids. Measured on "Computer & Office": 1,025,929 rows read and
// discarded to return 4, taking 4–12s. Adding (categoryId, id DESC) did not
// help on its own — the planner still preferred the backward scan.
//
// LATERAL removes the choice. Each category gets its own ordered index scan
// that stops after `take` rows, and the merge sorts at most take × categories.
// Same 14 homepage categories: worst case 10.1s -> 0.6s.
//
// Correctness for pagination: a row in the global newest `take` must also be
// within its own category's newest `take`, so taking `take` per category and
// re-sorting cannot miss one. Callers pass skip + limit as `take`.
function buildLateralRows(
  categoryIds: string[],
  take: number,
  extraWhere: Prisma.Sql[],
  descending: boolean,
): Prisma.Sql {
  const inner = extraWhere.length
    ? Prisma.sql`AND ${Prisma.join(extraWhere, " AND ")}`
    : Prisma.empty;
  const dir = descending ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  return Prisma.sql`
    SELECT x."id", x."name", x."imageUrl", x."category", x."categoryId"
    FROM unnest(ARRAY[${Prisma.join(categoryIds)}]::text[]) AS c(id)
    CROSS JOIN LATERAL (
      SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
      FROM "Product" p
      WHERE p."categoryId" = c.id ${inner}
      ORDER BY p."id" ${dir}
      LIMIT ${take}
    ) x
    ORDER BY x."id" ${dir}
    LIMIT ${take}
  `;
}

// Beyond this many rows the per-category fan-out (take × categories) costs more
// than it saves, so deep pages fall back to the plain query.
const LATERAL_MAX_TAKE = 400;

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // A burst of concurrent requests hitting cold `unstable_cache` entries can
  // race its (de)serialization and throw "Unexpected end of JSON input". A
  // sequential request always succeeds, so we retry a couple of times with a
  // short backoff before surfacing a 500 — this self-heals the transient race.
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { searchParams } = new URL(request.url);
    const askedQuery = searchParams.get("q");
    const category = searchParams.get("category");
    const askedCategoryId = searchParams.get("categoryId");
    // Home Office Storage asked for by its own name (the app's rows send the
    // category with its name as q; a search typed the same way) is browsed as
    // the category, so its checked storage comes first and the rest after it
    // (the owner, 2027-01-02). As a search it listed the category's newest,
    // ashtrays and lighters among them.
    const namesStorage =
      !!askedQuery &&
      askedQuery.trim().replace(/\s+/g, " ").toLowerCase() === "home office storage" &&
      (!askedCategoryId || askedCategoryId === STORAGE_FIRST_CATEGORY);
    const query = namesStorage ? null : askedQuery;
    const categoryId = namesStorage ? STORAGE_FIRST_CATEGORY : askedCategoryId;
    const sortBy = searchParams.get("sortBy");
    const getChips = searchParams.get("getChips");

    // Pagination params, held to what a page of this site asks for (security
    // audit 2026-10-08, M2). They reached the SQL exactly as parsed:
    // ?limit=100000 was a hundred thousand rows a request, and a negative or
    // non-numeric page was a database error. Now limit is 1 to 100 (the
    // largest any caller here asks for is the catalogue's 96) and page is a
    // whole number from 1, anything else reading as the default. Deep pages
    // are a real feature ("of N pages"), so page's only ceiling is one no
    // catalogue reaches, there to keep the offset a number Postgres can hold.
    const wholeParam = (name: string) => {
      const n = Number.parseInt(searchParams.get(name) ?? "", 10);
      return Number.isFinite(n) ? n : null;
    };
    const page = Math.min(1_000_000, Math.max(1, wholeParam("page") ?? 1));
    const limit = Math.min(100, Math.max(1, wholeParam("limit") ?? 40));
    const skip = (page - 1) * limit;

    const anchorId = searchParams.get("anchorId");

    // The search (lib/searchServer.ts, the owner's report of 2026-10-06 that
    // search was "very dumb"): the query read for what it means (budget and
    // quantity out, filler dropped, typos corrected), the category it names
    // found by whole words and read through its whole subtree, and products
    // ranked category first, then by how well their names match, a device's
    // accessories after the device. The as-you-type suggestions read the same
    // way, so the two never disagree. `pq` stays for the fuzzy last resort.
    const pq = parseQuery(query);
    // exact=1: "search instead for" what was typed, uncorrected.
    const resolved: ResolvedSearch | null = query && query.trim() ? await resolveSearch(query, { exact: searchParams.get("exact") === "1" }) : null;
    // Only filler ("best price") or only a budget: nothing to match.
    const searching = !!resolved && !resolved.intent.empty;
    const searchCond = resolved ? searchWhere(resolved) : null;

    // Load the (small) category table once; do all category work in memory so
    // the search SQL stays join-free and the FTS index remains usable.
    const allCats = await getCachedAllCategories();
    const catById = new Map(allCats.map((c) => [c.id, c]));

    // Moderation: products in these (adult-imagery) categories are hidden from
    // every product query. NULL-categoryId products are kept (they aren't in a
    // blocked category). Applied only in the filtered/browse branch below —
    // the homepage hero draws solely from clean "preferred" categories.
    const blockedIds = Array.from(blockedCategoryIdSet(allCats));
    const moderationExclusion: Prisma.Sql[] = [];
    if (blockedIds.length) {
      moderationExclusion.push(Prisma.sql`(p."categoryId" IS NULL OR p."categoryId" NOT IN (${Prisma.join(blockedIds)}))`);
    }
    // Also drop adult-named products that slipped into other categories: the
    // stored flag (Product.isBlockedName), not the 650-character name pattern
    // it is set from, which every query here used to run on every row it read.
    moderationExclusion.push(Prisma.sql`p."isBlockedName" = false`);
    // Last resort: individual products whose problem is the photograph, which
    // neither the category name nor the product name can express. See
    // BLOCKED_PRODUCT_IDS.
    const blockedProductIds = blockedProductIdList();
    if (blockedProductIds) {
      moderationExclusion.push(Prisma.sql`p."id" NOT IN (${Prisma.join(blockedProductIds)})`);
    }
    // The app (client=app) also leaves out smoking and weapons products (lib/app-hidden.ts); the website keeps them.
    // In moderationExclusion, so every query below (counts, facets, the LATERAL fast path) leaves them out too.
    const forApp = isAppClient(searchParams);
    if (forApp) {
      moderationExclusion.push(Prisma.sql`p."id" NOT IN (${Prisma.join(appHiddenIdList())})`);
    }
    // A showcase (view=showcase: the app's home feeds, rows, store banners and
    // kits) never shows smoking, lighters, weapons or revealing finds, and from
    // Home Office Storage only its checked storage (lib/showcase.ts).
    const showcase = isShowcase(searchParams);
    if (showcase) {
      moderationExclusion.push(showcaseSql());
    }

    // All conditions reference ONLY the Product `p`.
    // conditions       = final filtered query (search + category + anchor)
    // facetConditions  = search + anchor only (NO active-category filter), so
    //   the "narrow by category" chips reflect the whole search, not the slice
    //   the user has already drilled into.
    const conditions: Prisma.Sql[] = [];
    const facetConditions: Prisma.Sql[] = [];

    // Set when browsing by category: the requested categories plus every
    // descendant, minus moderated ones. Kept out here so the LATERAL fast path
    // below can scan them one at a time.
    let browseCatIds: string[] | null = null;

    if (anchorId) {
      const anchor = Prisma.sql`p."id" <= ${parseInt(anchorId, 10)}`;
      conditions.push(anchor);
      facetConditions.push(anchor);
    }

    if (searching && searchCond) {
      conditions.push(searchCond);
      facetConditions.push(searchCond);
    } else if (resolved && !searching) {
      // A query with nothing to match finds nothing, rather than the whole catalogue.
      conditions.push(Prisma.sql`FALSE`);
    }

    if (categoryId) {
      const targetCatIds = categoryId.includes(",") ? categoryId.split(",") : [categoryId];

      // Expand each requested category to all its descendants (products attach
      // only to leaves) using the in-memory adjacency list.
      const childrenMap = new Map<string, string[]>();
      for (const cat of allCats) {
        if (cat.parentId) {
          if (!childrenMap.has(cat.parentId)) childrenMap.set(cat.parentId, []);
          childrenMap.get(cat.parentId)!.push(cat.id);
        }
      }
      const descendantSet = new Set<string>(targetCatIds);
      const queue = [...targetCatIds];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        for (const child of childrenMap.get(curr) ?? []) {
          if (!descendantSet.has(child)) {
            descendantSet.add(child);
            queue.push(child);
          }
        }
      }
      conditions.push(Prisma.sql`p."categoryId" IN (${Prisma.join(Array.from(descendantSet))})`);
      // Drop blocked categories here rather than carrying the NOT IN clause
      // into the LATERAL, where each scan is already pinned to one category.
      const blockedSet = blockedCategoryIdSet(allCats);
      browseCatIds = Array.from(descendantSet).filter((id) => !blockedSet.has(id));
    } else if (category) {
      conditions.push(Prisma.sql`p."category" ILIKE ${"%" + category + "%"}`);
    }

    const hasFilters = conditions.length > 0;

    // Base sort. When searching, the core prepends a relevance score so the
    // most relevant products lead regardless of recency.
    const baseOrderSql =
      sortBy === "alpha" ? Prisma.sql`p."name" ASC, p."id" DESC`
      : sortBy === "za" ? Prisma.sql`p."name" DESC, p."id" DESC`
      : sortBy === "oldest" ? Prisma.sql`p."id" ASC`
      : Prisma.sql`p."id" DESC`; // "newest" / default
    // A search is in its own order (searchScore) unless the shopper chose
    // one: "A – Z" on results is the matches from A to Z. The app sends no
    // sortBy and the results page sends "relevance", so both keep the
    // search's order.
    const chosenSort = sortBy === "alpha" || sortBy === "za" || sortBy === "oldest" || sortBy === "newest";
    const ranked = searching && !!resolved && !chosenSort;
    // A search's A–Z reads names the way a reader does. The database's
    // collation is C, byte order: the 4,872 names that start with spaces
    // come first, and the 1,831 that start lower-case after every capital
    // (measured 2026-10-06). A search orders a few thousand rows, so the
    // expression costs nothing there; the catalogue's own A–Z, over 1.08M
    // rows, keeps the name index and its order.
    const readerName = Prisma.sql`btrim(p."name") COLLATE "und-x-icu"`;
    const chosenOrderSql =
      sortBy === "alpha" ? Prisma.sql`${readerName} ASC, p."id" DESC`
      : sortBy === "za" ? Prisma.sql`${readerName} DESC, p."id" DESC`
      : baseOrderSql;
    const orderSql = !searching || !resolved ? baseOrderSql : ranked ? Prisma.sql`${searchScore(resolved)} DESC, ${baseOrderSql}` : chosenOrderSql;

    let products: MappedProduct[] = [];
    let total = 0;
    let totalCapped = false;
    /** Nothing had every word: these are close matches (some words, or a near spelling). */
    let looseMatch = false;
    /** `label`: the name as a chip says it (categoryLabel: "Solid T-Shirts" for "Solid"). */
    let facets: Array<{ id: string; name: string; label: string; parentName: string | null; thumbnailUrl: string | null; count: number }> = [];

    // Homepage hero (no filters, page 1 only) -> a diverse mix drawn ONLY
    // from these 5 preferred top-level categories. Fixed (not re-randomized
    // every call) and a single windowed query (not N per-category round
    // trips). Load-more reuses this branch (excludeIds strips shown items).
    // `sortBy=alpha` (the full catalogue's A–Z view) opts OUT of this diverse
    // feed and falls through to the deterministic, name-ordered browse branch
    // so the whole catalogue truly starts at A.
    // This branch draws a fresh random sample per request, so its response is
    // the one thing here that must never be cached at the edge — a shared copy
    // would freeze one shuffle in place for everybody.
    const isRandomisedFeed = !hasFilters && page === 1 && sortBy !== "alpha" && sortBy !== "za" && sortBy !== "oldest";

    if (isRandomisedFeed) {
      const excludeParam = searchParams.get('excludeIds');
      const excludeIds = excludeParam ? excludeParam.split(',').map(id => parseInt(id, 10)).filter(id => !isNaN(id)) : [];

      // The hero's pool is the daily refresh's; for the app its hidden ids
      // are left out before the draw, so a page stays full.
      const result = await getHeroFeed(limit, forApp ? [...excludeIds, ...appHiddenIdList()] : excludeIds);
      products = result.products;
      total = result.total;
    } else {
      // Deterministic, real-offset query — used for every filtered request
      // (search / category / anchor) AND for unfiltered browsing past page 1,
      // so numbered pagination returns stable pages. JOIN-FREE: all conditions
      // reference only Product `p`, which keeps the FTS GIN index usable (a
      // Category join here dropped search from ~300ms to ~3s).
      // Fold the moderation exclusion into every query in this branch (it also
      // covers unfiltered page 2+ browsing, which has no other conditions).
      const browseConds = [...conditions, ...moderationExclusion];
      const whereSql = browseConds.length ? Prisma.sql`WHERE ${Prisma.join(browseConds, " AND ")}` : Prisma.empty;

      // For a text search, counting every matching row across 600k+ products is
      // slow and nobody paginates past ~20 pages anyway, so we cap the count:
      // count up to SEARCH_COUNT_CAP and, if we hit it, report "cap+". Category
      // browsing keeps the exact count (categoryId is indexed and cheap).
      const SEARCH_COUNT_CAP = 1000;
      // Unfiltered browse (the A–Z full catalogue, page 2+, etc.) would
      // otherwise pay a full COUNT with the moderation regex over 600k+ rows
      // (~4s). The grand total barely moves, so reuse the cached count instead.
      const isUnfilteredBrowse = conditions.length === 0 && !searching;
      const countSql = searching
        ? Prisma.sql`SELECT COUNT(*)::int AS count FROM (SELECT 1 FROM "Product" p ${whereSql} LIMIT ${SEARCH_COUNT_CAP}) x`
        : isUnfilteredBrowse
        ? Prisma.sql`SELECT 0::int AS count`
        : Prisma.sql`SELECT COUNT(*)::int AS count FROM "Product" p ${whereSql}`;

      // Category facets ("narrow by category" chips) for the search-results UI,
      // over the search only (ignoring the active category) so users can pivot
      // across every category the query hit — like Alibaba's category rail.
      // Grouped by categoryId over a bounded SAMPLE of matches (names resolved
      // in memory afterwards) so a broad query like "bags" doesn't pay a
      // multi-second GROUP BY; category ORDERING stays stable.
      const wantFacets = Boolean(getChips && searching && facetConditions.length > 0);
      const facetConds = [...facetConditions, ...moderationExclusion];
      const facetWhere = wantFacets ? Prisma.sql`WHERE ${Prisma.join(facetConds, " AND ")}` : Prisma.empty;
      const FACET_SAMPLE = 4000;
      const facetQuery = wantFacets
        ? prisma.$queryRaw<Array<{ categoryId: string | null; count: number }>>(
            Prisma.sql`
              SELECT s."categoryId", COUNT(*)::int AS count
              FROM (SELECT p."categoryId" FROM "Product" p ${facetWhere} LIMIT ${FACET_SAMPLE}) s
              WHERE s."categoryId" IS NOT NULL
              GROUP BY s."categoryId"
              -- Equal counts in a stable order, so the chips do not swap places between loads.
              ORDER BY count DESC, s."categoryId"
              LIMIT 18
            `
          )
        : Promise.resolve([]);

      // Plain category browsing — no text search, ordered by id — is the shape
      // the backward-pkey-scan trap bites (see buildLateralRows). It is also
      // the shape the app's home feed issues 14 times per open, so it gets the
      // per-category path. Everything else (search relevance, name ordering,
      // deep pages) keeps the straightforward query.
      const idOrdered = sortBy !== "alpha" && sortBy !== "za";
      const useLateral =
        browseCatIds !== null &&
        browseCatIds.length > 0 &&
        !searching &&
        idOrdered &&
        skip + limit <= LATERAL_MAX_TAKE;

      // The bounded set a search is ranked over (see rankWindow below), for
      // pages within it; deeper pages rank every match, as before.
      const RANK_PRIMARY = 2500;
      const RANK_TEXT = 3000;
      const otherConds = [...conditions.filter((c) => c !== searchCond), ...moderationExclusion];
      const otherWhere = otherConds.length ? Prisma.sql`AND ${Prisma.join(otherConds, " AND ")}` : Prisma.empty;
      const leaves = resolved ? primaryLeaves(resolved) : [];
      const textCond = resolved ? searchTextWhere(resolved) : null;
      // The thing itself whatever its colour, when the category is wider
      // than the words (lib/searchServer.ts kindMatch): "water & shoe" for
      // "black water shoes", which every-word matching would leave out.
      const kindCond = resolved ? searchKindWhere(resolved) : null;
      // The listings that say the colour asked for, in the category and among
      // the thing itself: the parts below read at most RANK_PRIMARY of a
      // category, and RANK_TEXT of the thing, in no particular order, and Men's
      // Shirts alone has 2,918, of which 10 say red.
      const colourCond = resolved ? searchColourWhere(resolved) : null;
      // In the search's order a part is any of its rows (the score orders
      // the set); in a chosen order, each part's first rows in that order,
      // so the set's first pages are exactly the matches' first pages.
      const partOrder = ranked ? Prisma.empty : Prisma.sql`ORDER BY ${chosenOrderSql}`;
      const rankWindow =
        searching && resolved && skip + limit <= (ranked ? RANK_TEXT : RANK_PRIMARY) && (leaves.length || textCond || kindCond)
          ? Prisma.join(
              [
                ...(leaves.length ? [Prisma.sql`(SELECT p."id" FROM "Product" p WHERE p."categoryId" IN (${Prisma.join(leaves)}) ${otherWhere} ${partOrder} LIMIT ${RANK_PRIMARY})`] : []),
                ...(colourCond && leaves.length ? [Prisma.sql`(SELECT p."id" FROM "Product" p WHERE p."categoryId" IN (${Prisma.join(leaves)}) AND ${colourCond} ${otherWhere} ${partOrder} LIMIT ${RANK_PRIMARY})`] : []),
                ...(colourCond && kindCond ? [Prisma.sql`(SELECT p."id" FROM "Product" p WHERE ${kindCond} AND ${colourCond} ${otherWhere} ${partOrder} LIMIT ${RANK_PRIMARY})`] : []),
                ...(textCond ? [Prisma.sql`(SELECT p."id" FROM "Product" p WHERE ${textCond} ${otherWhere} ${partOrder} LIMIT ${RANK_TEXT})`] : []),
                ...(kindCond ? [Prisma.sql`(SELECT p."id" FROM "Product" p WHERE ${kindCond} ${otherWhere} ${partOrder} LIMIT ${RANK_TEXT})`] : []),
              ],
              " UNION ",
            )
          : null;

      // Home Office Storage, browsed in its default order: the products checked
      // as real storage come first (lib/storage-first.ts), newest first, then
      // the rest of the category as before. The checked ones still there and
      // visible are read as ids (a few thousand, by the primary key), so a page
      // is a slice of them, the rest's query told to leave them out, or both.
      // Any other category, a search, a chosen order or an anchor: unchanged.
      const storageFirst =
        categoryId === STORAGE_FIRST_CATEGORY &&
        browseCatIds !== null &&
        browseCatIds.length > 0 &&
        !searching &&
        idOrdered &&
        sortBy !== "oldest" &&
        !anchorId;
      type Row = { id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null };
      const storageFirstRows = async (): Promise<Row[]> => {
        const cats = Prisma.join(browseCatIds!);
        const modAnd = moderationExclusion.length ? Prisma.sql`AND ${Prisma.join(moderationExclusion, " AND ")}` : Prisma.empty;
        const firstIds = (
          await prisma.$queryRaw<Array<{ id: number }>>(Prisma.sql`
            SELECT p."id" FROM "Product" p
            WHERE p."id" = ANY(${STORAGE_FIRST_IDS as number[]}::int[]) AND p."categoryId" IN (${cats}) ${modAnd}
            ORDER BY p."id" DESC
          `)
        ).map((r) => r.id);
        const pageFirst = firstIds.slice(skip, skip + limit);
        const restTake = limit - pageFirst.length;
        const restSkip = Math.max(0, skip - firstIds.length);
        const notFirst = Prisma.sql`NOT (p."id" = ANY(${STORAGE_FIRST_IDS as number[]}::int[]))`;
        const [firstRows, restRows] = await Promise.all([
          pageFirst.length
            ? prisma.$queryRaw<Row[]>(Prisma.sql`
                SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
                FROM "Product" p WHERE p."id" = ANY(${pageFirst}::int[])
              `)
            : Promise.resolve([] as Row[]),
          restTake <= 0
            ? Promise.resolve([] as Row[])
            : restSkip + restTake <= LATERAL_MAX_TAKE
            ? prisma
                .$queryRaw<Row[]>(buildLateralRows(browseCatIds!, restSkip + restTake, [...moderationExclusion, notFirst], true))
                .then((r) => r.slice(restSkip))
            : prisma.$queryRaw<Row[]>(Prisma.sql`
                SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
                FROM "Product" p
                WHERE p."categoryId" IN (${cats}) ${modAnd} AND ${notFirst}
                ORDER BY p."id" DESC
                LIMIT ${restTake} OFFSET ${restSkip}
              `),
        ]);
        const byId = new Map(firstRows.map((r) => [r.id, r]));
        return [...pageFirst.map((id) => byId.get(id)).filter((r): r is Row => Boolean(r)), ...restRows];
      };

      const rowsQuery = storageFirst
        ? storageFirstRows()
        : useLateral
        ? prisma
            .$queryRaw<Array<{ id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null }>>(
              buildLateralRows(
                browseCatIds!,
                skip + limit,
                [
                  // moderationExclusion, not a hand-copied subset of it. This
                  // branch previously listed only the name regex, so a rule
                  // added to moderationExclusion silently did not apply to
                  // plain category browsing — which is the most common query
                  // the catalogue serves. The blocked-product-id rule was
                  // invisible here until this was fixed.
                  ...moderationExclusion,
                  ...(anchorId ? [Prisma.sql`p."id" <= ${parseInt(anchorId, 10)}`] : []),
                ],
                sortBy !== "oldest",
              )
            )
            // The LATERAL returns the global first skip+limit rows; drop the
            // pages already served to leave this one.
            .then((r) => r.slice(skip))
        : rankWindow
        ? // A search, ranked over a bounded set: the category it names (its
          // subtree, by the categoryId index) and the first names the text
          // index matches, never every match. "mobile phone" matches 22,314
          // names; ranking all of them took 1.6s, ranking these ~5,500 a
          // fraction of that. Each part has the page's other conditions
          // (moderation, a chosen category, the anchor), and the order is
          // the full searchScore within the set, or the order chosen.
          prisma.$queryRaw<Array<{ id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null }>>(
            Prisma.sql`
              WITH cand AS (
                ${rankWindow}
              )
              SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
              FROM "Product" p JOIN cand ON cand."id" = p."id"
              ORDER BY ${orderSql}
              LIMIT ${limit} OFFSET ${skip}
            `
          )
        : prisma.$queryRaw<Array<{ id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null }>>(
            Prisma.sql`
              SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
              FROM "Product" p
              ${whereSql}
              ORDER BY ${orderSql}
              LIMIT ${limit} OFFSET ${skip}
            `
          );

      // Category browsing takes its total from the categories' stored counts
      // (Category.productCount, refreshed daily): no COUNT(*) on a request. With
      // an anchor too, where the exact figure would leave out the products added
      // after it; none have been since the CJ sync stopped (9db03cb), and a
      // total a few high is what "load more" needs. A search still counts, up to
      // SEARCH_COUNT_CAP.
      const countQuery: Promise<number> =
        browseCatIds !== null && browseCatIds.length > 0 && !searching
          ? getCachedCategoryProductCount(browseCatIds)
          : prisma
              .$queryRaw<Array<{ count: number }>>(countSql)
              .then((r) => Number(r[0]?.count ?? 0));

      // One round trip: page rows, (capped) count and facets in parallel.
      const [rows, countValue, facetRows] = await Promise.all([
        rowsQuery,
        countQuery,
        facetQuery,
      ]);

      products = rows.map((r: HeroProduct) => ({
        id: r.id,
        name: r.name,
        imageUrl: r.imageUrl,
        category: r.category,
        categoryRef: r.categoryId ? { name: catById.get(r.categoryId)?.name ?? null } : null
      }));
      total = isUnfilteredBrowse ? await getCachedProductCount() : countValue;
      totalCapped = searching && total >= SEARCH_COUNT_CAP;

      facets = facetRows
        .map((f) => ({ id: f.categoryId, cat: f.categoryId ? catById.get(f.categoryId) : undefined, count: Number(f.count) }))
        .filter((f): f is { id: string; cat: CategoryLite; count: number } => Boolean(f.id && f.cat))
        // The app never offers Smoking Accessories as a chip (lib/smoking-category.ts); its products still come.
        .filter((f) => !(forApp && f.id === SMOKING_CATEGORY))
        .map((f) => ({ id: f.id, name: f.cat.name, label: categoryLabel(f.cat.name, f.cat.parentName), parentName: f.cat.parentName, thumbnailUrl: f.cat.thumbnailUrl, count: f.count }));
      // Words that say whom it is for ("men's red button down shirt") are not
      // offered someone else's categories to narrow to: the owner's photo
      // search showed Blouses & Shirts and Women's Long-Sleeved Shirts first
      // among the chips for a man's shirt (2026-10-07). Their products still
      // come, after everyone's own (searchScore); the chips are for the rest,
      // unless they are all there is.
      const theirs = resolved?.elsewhere ? new Set(resolved.elsewhere.leaves) : null;
      if (theirs) {
        const own = facets.filter((f) => !theirs.has(f.id));
        if (own.length) facets = own;
      }

      // Nothing has every word: products with some of them, best first, so
      // "red leather office chair" still finds chairs. Page 1 only, so
      // pagination stays coherent.
      const relaxed = searching && resolved && products.length === 0 && page === 1 ? searchLooseWhere(resolved) : null;
      if (relaxed && resolved) {
        // The best of them always; shown in the shopper's order if they chose
        // one. Ranked over a bounded set, as the main search is: an any-word
        // match can be hundreds of thousands of names.
        const best = Prisma.sql`
            WITH cand AS (
              SELECT p."id" FROM "Product" p
              WHERE ${Prisma.join([relaxed, ...moderationExclusion], " AND ")}
              LIMIT 6000
            )
            SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
            FROM "Product" p JOIN cand ON cand."id" = p."id"
            ORDER BY ${searchScore(resolved)} DESC, p."id" DESC
            LIMIT ${limit}
          `;
        const looseRows = await prisma.$queryRaw<Array<{ id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null }>>(
          ranked ? best : Prisma.sql`SELECT * FROM (${best}) p ORDER BY ${chosenOrderSql}`
        );
        products = looseRows.map((r) => ({
          id: r.id,
          name: r.name,
          imageUrl: r.imageUrl,
          category: r.category,
          categoryRef: r.categoryId ? { name: catById.get(r.categoryId)?.name ?? null } : null,
        }));
        total = products.length;
        looseMatch = products.length > 0;
      }

      // Typo-tolerant last resort: still nothing (e.g. "iphn cabel") retries
      // with pg_trgm fuzzy matching on what was left to match, so the shopper
      // gets close results instead of an empty page.
      if (products.length === 0 && searching && resolved && page === 1) {
        const fuzzyPq = { ...pq, phrase: resolved.intent.text };
        const fuzzyWhere = Prisma.sql`WHERE ${Prisma.join([buildFuzzyWhere(fuzzyPq), ...moderationExclusion], " AND ")}`;
        const fuzzyRows = await prisma.$queryRaw<Array<{ id: number; name: string; imageUrl: string | null; category: string | null; categoryId: string | null }>>(
          Prisma.sql`
            SELECT p."id", p."name", p."imageUrl", p."category", p."categoryId"
            FROM "Product" p
            ${fuzzyWhere}
            ORDER BY ${buildFuzzyOrderBy(fuzzyPq)}
            LIMIT ${limit}
          `
        );
        products = fuzzyRows.map((r) => ({
          id: r.id,
          name: r.name,
          imageUrl: r.imageUrl,
          category: r.category,
          categoryRef: r.categoryId ? { name: catById.get(r.categoryId)?.name ?? null } : null,
        }));
        total = products.length;
        looseMatch = products.length > 0;
      }
    }

    // Everything except the shuffled feed is a pure function of the query
    // string over a catalogue the cron sync touches once a day, so let Vercel's
    // edge answer repeats without waking the function. The app's home feed
    // fires the same 14 category requests on every open; only the first of them
    // reaches Postgres.
    return NextResponse.json(
      {
        success: true,
        data: forClient(products, forApp),
        facets,
        // How the query was read, for the results page to say so: what was
        // searched (and what was typed, if a typo was corrected), the budget
        // and quantity taken out of it, the category it names, and whether
        // these are only close matches.
        search: resolved
          ? {
              text: resolved.intent.text,
              typed: resolved.read.text,
              corrected: resolved.corrected,
              empty: resolved.intent.empty,
              budget: resolved.intent.budget,
              quantity: resolved.intent.quantity,
              primary: resolved.categories.primary.filter((h) => !(forApp && h.id === SMOKING_CATEGORY)).map((h) => ({ id: h.id, name: h.name, label: categoryLabel(h.name, h.path[h.path.length - 1]), total: h.total, path: h.path })),
              related: resolved.categories.related.filter((h) => !(forApp && h.id === SMOKING_CATEGORY)).slice(0, 8).map((h) => ({ id: h.id, name: h.name, total: h.total })),
              loose: looseMatch,
            }
          : null,
        pagination: {
          total,
          totalCapped,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      },
      {
        headers: {
          // Moderation-sensitive: this response is filtered by the blocked
          // category set and the blocked-name regex, so a stale edge copy is a
          // blocked product still on the site. See the note on the constant.
          "Cache-Control": isRandomisedFeed
            ? "no-store"
            : MODERATION_SENSITIVE_CACHE_CONTROL,
        },
      }
    );
    } catch (error: unknown) {
      lastError = error;
      console.error(`Failed to fetch products (attempt ${attempt + 1}/3):`, error);
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
        continue;
      }
    }
  }

  // All retries exhausted — return JSON (not plain text) with safe empty
  // defaults so clients that call res.json() unconditionally never throw
  // "Unexpected token 'I'… is not valid JSON".
  console.error("Products request failed after retries:", lastError);
  return NextResponse.json(
    {
      success: false,
      error: "Internal Server Error",
      data: [],
      facets: [],
      pagination: { total: 0, totalCapped: false, page: 1, limit: 0, totalPages: 1 },
    },
    { status: 500 }
  );
}
