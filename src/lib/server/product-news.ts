import "server-only";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getCdnUrl } from "@/lib/cdn";
import { blockedCategoryIdSet, blockedProductIdList } from "@/lib/moderation";
import { appHiddenIdList } from "@/lib/app-hidden";
import { readSnapshotNow } from "@/lib/snapshotStore";
import type { HeroProduct } from "@/lib/products";
import {
  MIN_GAP_MINUTES,
  NEWS_TTL_SECONDS,
  NOTICE_KEEP_DAYS,
  PER_DAY,
  SIGNAL_DAYS,
  TRENDING_DAYS,
  WEIGHT,
  categoryOrder,
  isDue,
  kindOrder,
  minShared,
  nameKey,
  nameKeywords,
  productNewsText,
  rankCategories,
  readableName,
  seedProducts,
  type NewsKind,
  type Signal,
} from "@/lib/product-news-rules";
import { ANDROID_PRODUCTS_CHANNEL, fcmConfigured, sendPush } from "@/lib/server/fcm";
import { forgetPushTokens, pushTokensOf } from "@/lib/server/push-devices";

/**
 * Each run of product suggestions (/api/cron/product-news/, three times a day; the rules are lib/product-news-rules.ts):
 * every customer with a phone signed up for notifications and due one gets a product of the kind whose turn it is
 * (similar, liked, trending, discover; the next kind when that one has nothing), with its picture, name and why, on the
 * app's "Products for you" channel; a tap opens the product.
 *
 * A product only as the catalogue would show it (lib/moderation.ts: no blocked category, name or product), with a
 * picture, never one the customer has opened, saved, asked about or been sent, nor one named the same.
 *
 * Each suggestion is recorded (ProductNotice) before it is sent, and only if no other run recorded one within the gap,
 * so two runs at once never send twice; given back when no phone could be reached. Never logs a customer, a token or a
 * product name: counts only.
 */

export interface ProductNewsReport {
  dryRun: boolean;
  /** Customers with a phone signed up now. */
  accounts: number;
  /** Not due yet (today's are sent, or one went within the gap). */
  notDue: number;
  /** Due, but nothing to suggest. */
  nothing: number;
  sent: number;
  /** Sent (or, in a dry run, picked) by kind. */
  kinds: Record<NewsKind, number>;
  /** Recorded, but no phone could be reached (given back). */
  unreached: number;
  /** Stopped before the end for time (the rest go in the next run). */
  stoppedEarly: boolean;
  /** dryRun only: what would go, without who. */
  picks?: { kind: NewsKind; productId: number; categoryId: string | null }[];
}

type Category = { id: string; name: string; parentId: string | null };
type Pick = { id: number; name: string; imageUrl: string; categoryId: string | null };
type Choice = Pick & { kind: NewsKind; how?: Signal["how"] };

/** The catalogue's own filters, for every pick (moderation's blocked names; a picture). */
const SHOWN = `p."isBlockedName" = false AND p."imageUrl" IS NOT NULL AND p."imageUrl" <> ''`;

export async function runProductNews(opts: { now?: Date; dryRun?: boolean; budgetMs?: number } = {}): Promise<ProductNewsReport> {
  const now = opts.now ?? new Date();
  const dryRun = !!opts.dryRun;
  const started = Date.now();
  const budgetMs = opts.budgetMs ?? 240_000;
  const report: ProductNewsReport = {
    dryRun,
    accounts: 0,
    notDue: 0,
    nothing: 0,
    sent: 0,
    kinds: { similar: 0, liked: 0, trending: 0, discover: 0 },
    unreached: 0,
    stoppedEarly: false,
    ...(dryRun ? { picks: [] } : {}),
  };
  if (!dryRun && !fcmConfigured()) return report;

  const categories = await prisma.category.findMany({ select: { id: true, name: true, parentId: true } });
  const byId = new Map<string, Category>(categories.map((c) => [c.id, c]));
  const blockedCats = blockedCategoryIdSet(categories);
  // These go only to the app, so its hidden ids (lib/app-hidden.ts) are never picked either.
  const blockedProducts = [...(blockedProductIdList() ?? []), ...appHiddenIdList()];
  const shown = (p: { id: number; name: string; imageUrl?: string | null; categoryId: string | null }) =>
    readableName(p.name) && !!p.imageUrl && !(p.categoryId && blockedCats.has(p.categoryId)) && !blockedProducts.includes(p.id);
  const popularPool: Pick[] = ((await readSnapshotNow<HeroProduct[]>("hero-pool", "current")) ?? [])
    .filter(shown)
    .map((p) => ({ id: p.id, name: p.name, imageUrl: p.imageUrl!, categoryId: p.categoryId }));
  // What everyone has been opening and asking about lately: counts only, never who.
  const trendingRows = await prisma.$queryRawUnsafe<Pick[]>(
    `SELECT p."id", p."name", p."imageUrl", p."categoryId"
     FROM (
       SELECT "productId", count(*)::int AS n FROM "ProductView" WHERE "viewedAt" > now() - make_interval(days => $1::int) GROUP BY 1
       UNION ALL
       SELECT "productId", 3 * count(*)::int FROM "Inquiry" WHERE "productId" IS NOT NULL AND "createdAt" > now() - make_interval(days => $1::int) GROUP BY 1
     ) t JOIN "Product" p ON p."id" = t."productId"
     WHERE ${SHOWN}
     GROUP BY p."id", p."name", p."imageUrl", p."categoryId"
     ORDER BY sum(t.n) DESC, p."id"
     LIMIT 80`,
    TRENDING_DAYS,
  );
  const trendingPool = [...trendingRows.filter(shown), ...popularPool.filter((p) => !trendingRows.some((t) => t.id === p.id))];

  if (!dryRun) {
    await prisma.$executeRaw`DELETE FROM "ProductNotice" WHERE "sentAt" < now() - make_interval(days => ${NOTICE_KEEP_DAYS}::int)`;
  }
  const accounts = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT DISTINCT d."userId"
    FROM "AppPushDevice" d
    JOIN "MobileSession" s ON s."id" = d."sessionId" AND s."userId" = d."userId"
    JOIN "MobileUser" u ON u."id" = d."userId"
    WHERE s."expiresAt" > now() AND u."accountStatus" = 'ACTIVE'`;
  report.accounts = accounts.length;

  for (const { userId } of accounts) {
    if (Date.now() - started > budgetMs) {
      report.stoppedEarly = true;
      break;
    }
    const sent = await prisma.$queryRaw<{ productId: number; sentAt: Date; categoryId: string | null; name: string | null }[]>`
      SELECT n."productId", n."sentAt", p."categoryId", p."name"
      FROM "ProductNotice" n LEFT JOIN "Product" p ON p."id" = n."productId"
      WHERE n."userId" = ${userId}
      ORDER BY n."sentAt" DESC
      LIMIT 1000`;
    if (!isDue(sent.map((s) => s.sentAt), now)) {
      report.notDue++;
      continue;
    }
    const rows = await prisma.$queryRaw<{ productId: number; name: string; categoryId: string | null; weight: number; ageDays: number; how: string }[]>`
      SELECT v."productId", p."name", p."categoryId", ${WEIGHT.viewed}::int AS weight, (EXTRACT(EPOCH FROM (now() - v."viewedAt")) / 86400)::float8 AS "ageDays", 'viewed' AS how
      FROM "ProductView" v JOIN "Product" p ON p."id" = v."productId"
      WHERE v."userId" = ${userId} AND v."viewedAt" > now() - make_interval(days => ${SIGNAL_DAYS}::int)
      UNION ALL
      SELECT f."productId", p."name", p."categoryId", ${WEIGHT.saved}::int, (EXTRACT(EPOCH FROM (now() - f."createdAt")) / 86400)::float8, 'saved'
      FROM "ProductFavourite" f JOIN "Product" p ON p."id" = f."productId"
      WHERE f."userId" = ${userId}
      UNION ALL
      SELECT i."productId", p."name", p."categoryId", ${WEIGHT.asked}::int, (EXTRACT(EPOCH FROM (now() - i."createdAt")) / 86400)::float8, 'asked'
      FROM "Inquiry" i JOIN "Product" p ON p."id" = i."productId"
      WHERE i."userId" = ${userId} AND i."productId" IS NOT NULL`;
    const signals: Signal[] = rows
      .filter((r) => !(r.categoryId && blockedCats.has(r.categoryId)))
      .map((r) => ({ productId: r.productId, name: r.name, categoryId: r.categoryId, weight: Number(r.weight), ageDays: Number(r.ageDays), how: r.how as Signal["how"] }));

    const exclude = [...new Set([...rows.map((s) => s.productId), ...sent.map((s) => s.productId), ...blockedProducts])];
    const seenNames = new Set([...rows.map((r) => nameKey(r.name)), ...sent.filter((s) => s.name).map((s) => nameKey(s.name!))]);
    const recentCats = sent.slice(0, 2).map((s) => s.categoryId);
    const ok = (p: Pick) => !exclude.includes(p.id) && !seenNames.has(nameKey(p.name));
    const ranked = rankCategories(signals).filter((c) => !blockedCats.has(c));
    const theirCats = new Set(signals.map((s) => s.categoryId).filter(Boolean) as string[]);

    let choice: Choice | null = null;
    // Twice: first keeping off the last two suggestions' categories, then, if nothing else can be found, not.
    for (const avoid of [recentCats, []] as (string | null)[][]) {
      const fresh = (p: Pick) => ok(p) && !(p.categoryId && avoid.includes(p.categoryId));
      for (const kind of kindOrder(sent.length, signals.length > 0)) {
        if (kind === "similar") choice = await similarPick(seedProducts(signals), sent.length, exclude, seenNames, avoid, byId, blockedCats);
        else if (kind === "liked") {
          const pick = await likedPick(categoryOrder(ranked, recentCats), exclude, seenNames, avoid, byId, blockedCats);
          choice = pick && { ...pick, kind };
        } else if (kind === "trending") {
          const pick = randomOf(trendingPool.slice(0, 40).filter(fresh)) ?? randomOf(trendingPool.filter(fresh));
          choice = pick && { ...pick, kind };
        } else {
          const pick = randomOf(popularPool.filter((p) => fresh(p) && !(p.categoryId && theirCats.has(p.categoryId))));
          choice = pick && { ...pick, kind };
        }
        if (choice) break;
      }
      if (choice) break;
    }
    if (!choice) {
      report.nothing++;
      continue;
    }

    if (dryRun) {
      report.picks!.push({ kind: choice.kind, productId: choice.id, categoryId: choice.categoryId });
      report.kinds[choice.kind]++;
      continue;
    }

    const claim = crypto.randomUUID();
    const matched = choice.kind === "similar" || choice.kind === "liked";
    const claimed = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "ProductNotice" ("id", "userId", "productId", "matched", "sentAt")
      SELECT ${claim}, ${userId}, ${choice.id}, ${matched}, now()
      WHERE NOT EXISTS (
        SELECT 1 FROM "ProductNotice" WHERE "userId" = ${userId} AND "sentAt" > now() - make_interval(mins => ${MIN_GAP_MINUTES}::int)
      ) AND (
        SELECT count(*) FROM "ProductNotice"
        WHERE "userId" = ${userId} AND ("sentAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date
      ) < ${PER_DAY}
      RETURNING "id"`;
    if (!claimed.length) {
      report.notDue++;
      continue;
    }

    const tokens = await pushTokensOf(userId);
    const text = productNewsText({
      productName: choice.name,
      categoryName: choice.categoryId ? (byId.get(choice.categoryId)?.name ?? null) : null,
      kind: choice.kind,
      how: choice.how,
    });
    const image = getCdnUrl(choice.imageUrl, 720) ?? undefined;
    const outcomes = await Promise.all(
      tokens.map((token) =>
        sendPush(token, {
          title: text.title,
          body: text.body,
          image,
          data: { kind: "product", productId: String(choice.id) },
          // Each its own notification: the day's stack, never replace one another.
          tag: `product-${choice.id}`,
          channel: ANDROID_PRODUCTS_CHANNEL,
          priority: "NORMAL",
          ttl: `${NEWS_TTL_SECONDS}s`,
        }),
      ),
    );
    const gone = tokens.filter((_, i) => outcomes[i] === "gone");
    if (gone.length) await forgetPushTokens(gone);
    if (outcomes.some((o) => o === "sent")) {
      report.sent++;
      report.kinds[choice.kind]++;
    } else {
      await prisma.$executeRaw`DELETE FROM "ProductNotice" WHERE "id" = ${claim}`;
      report.unreached++;
    }
  }
  console.info(
    `product news${dryRun ? " (dry run)" : ""}: ${report.accounts} accounts, ${report.sent} sent (${report.kinds.similar} similar, ${report.kinds.liked} liked, ${report.kinds.trending} trending, ${report.kinds.discover} discover), ${report.notDue} not due, ${report.nothing} nothing to suggest, ${report.unreached} unreached${report.stoppedEarly ? ", stopped early" : ""}`,
  );
  return report;
}

/**
 * A product like one the customer opened, saved or asked about: the seeds take turns (by how many they have been sent);
 * for each, its own category first, then the categories beside it, the most of its name's words in common.
 */
async function similarPick(
  seeds: Signal[],
  count: number,
  exclude: number[],
  seenNames: Set<string>,
  avoid: (string | null)[],
  byId: Map<string, Category>,
  blocked: Set<string>,
): Promise<Choice | null> {
  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[(count + i) % seeds.length];
    const keywords = nameKeywords(seed.name ?? "");
    if (!keywords.length || !seed.categoryId || avoid.includes(seed.categoryId)) continue;
    const parentId = byId.get(seed.categoryId)?.parentId ?? null;
    const beside = parentId ? [...byId.values()].filter((c) => c.parentId === parentId && c.id !== seed.categoryId && !blocked.has(c.id)).map((c) => c.id) : [];
    for (const cats of [[seed.categoryId], beside]) {
      if (!cats.length) continue;
      const rows = await prisma.$queryRawUnsafe<(Pick & { shared: number })[]>(
        `SELECT p."id", p."name", p."imageUrl", p."categoryId",
                (SELECT count(*) FROM unnest($2::text[]) k WHERE lower(p."name") LIKE '%' || k || '%')::int AS shared
         FROM "Product" p
         WHERE p."categoryId" = ANY($1::text[]) AND ${SHOWN} AND NOT (p."id" = ANY($3::int[]))
         ORDER BY shared DESC, random()
         LIMIT 24`,
        cats,
        keywords,
        exclude,
      );
      const pick = rows.find((r) => r.shared >= minShared(keywords) && readableName(r.name) && !seenNames.has(nameKey(r.name)) && !avoid.includes(r.categoryId));
      if (pick) return { id: pick.id, name: pick.name, imageUrl: pick.imageUrl, categoryId: pick.categoryId, kind: "similar", how: seed.how };
    }
  }
  return null;
}

/** A product from the customer's categories in turn; for each, then one beside it (the same parent), then its parent. */
async function likedPick(
  order: string[],
  exclude: number[],
  seenNames: Set<string>,
  avoid: (string | null)[],
  byId: Map<string, Category>,
  blocked: Set<string>,
): Promise<Pick | null> {
  const fits = (rows: Pick[]) => rows.find((p) => readableName(p.name) && !seenNames.has(nameKey(p.name)) && !avoid.includes(p.categoryId)) ?? null;
  for (const categoryId of order) {
    const own = fits(await pickIn([categoryId], exclude));
    if (own) return own;
    const parentId = byId.get(categoryId)?.parentId ?? null;
    if (parentId) {
      const siblings = [...byId.values()].filter((c) => c.parentId === parentId && c.id !== categoryId && !blocked.has(c.id)).map((c) => c.id);
      // A few of them, each on its own, rather than one random over every product of the branch.
      for (const sibling of shuffled(siblings).slice(0, 4)) {
        const near = fits(await pickIn([sibling], exclude));
        if (near) return near;
      }
      if (!blocked.has(parentId)) {
        const parent = fits(await pickIn([parentId], exclude));
        if (parent) return parent;
      }
    }
  }
  return null;
}

async function pickIn(categoryIds: string[], exclude: number[]): Promise<Pick[]> {
  const rows = await prisma.$queryRaw<Pick[]>`
    SELECT p."id", p."name", p."imageUrl", p."categoryId"
    FROM "Product" p
    WHERE p."categoryId" = ANY(${categoryIds}::text[])
      AND p."isBlockedName" = false
      AND p."imageUrl" IS NOT NULL AND p."imageUrl" <> ''
      AND NOT (p."id" = ANY(${exclude}::int[]))
    ORDER BY random()
    LIMIT 12`;
  return rows;
}

function randomOf<T>(list: T[]): T | null {
  return list.length ? list[crypto.randomInt(list.length)] : null;
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
