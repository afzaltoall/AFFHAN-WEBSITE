import "server-only";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getCdnUrl } from "@/lib/cdn";
import { blockedCategoryIdSet, blockedProductIdList } from "@/lib/moderation";
import { readSnapshotNow } from "@/lib/snapshotStore";
import type { HeroProduct } from "@/lib/products";
import {
  MATCHED_GAP_HOURS,
  NOTICE_KEEP_DAYS,
  POPULAR_GAP_HOURS,
  SIGNAL_DAYS,
  WEIGHT,
  categoryOrder,
  isDue,
  productNewsText,
  rankCategories,
  type Signal,
} from "@/lib/product-news-rules";
import { ANDROID_PRODUCTS_CHANNEL, fcmConfigured, sendPush } from "@/lib/server/fcm";
import { forgetPushTokens, pushTokensOf } from "@/lib/server/push-devices";

/**
 * The daily run of product suggestions (/api/cron/product-news/; the rules are lib/product-news-rules.ts): for every
 * customer with a phone signed up for notifications, due a suggestion and with one to give, the product's picture,
 * name and category, on the app's "Products for you" channel; a tap opens the product.
 *
 * A product only as the catalogue would show it (lib/moderation.ts: no blocked category, name or product), with a
 * picture, never one the customer has opened, saved, asked about or been sent. Matched: from their best categories in
 * turn, then a category beside it (the same parent), then the parent itself (EPROLO's products sit on branches too).
 * Otherwise, or with nothing to go on, one of the homepage's popular products.
 *
 * Each suggestion is recorded (ProductNotice) before it is sent, and only if no other run recorded one within the gap,
 * so two runs at once never send twice; given back when no phone could be reached. Never logs a customer, a token or a
 * product name: counts only.
 */

export interface ProductNewsReport {
  dryRun: boolean;
  /** Customers with a phone signed up now. */
  accounts: number;
  /** Not due yet (sent one within the gap). */
  notDue: number;
  /** Due, but nothing to suggest. */
  nothing: number;
  sent: number;
  matched: number;
  popular: number;
  /** Recorded, but no phone could be reached (given back). */
  unreached: number;
  /** Stopped before the end for time (the rest go in the next run). */
  stoppedEarly: boolean;
  /** dryRun only: what would go, without who. */
  picks?: { matched: boolean; productId: number; categoryId: string | null }[];
}

type Category = { id: string; name: string; parentId: string | null };
type Pick = { id: number; name: string; imageUrl: string; categoryId: string | null };

export async function runProductNews(opts: { now?: Date; dryRun?: boolean; budgetMs?: number } = {}): Promise<ProductNewsReport> {
  const now = opts.now ?? new Date();
  const dryRun = !!opts.dryRun;
  const started = Date.now();
  const budgetMs = opts.budgetMs ?? 240_000;
  const report: ProductNewsReport = { dryRun, accounts: 0, notDue: 0, nothing: 0, sent: 0, matched: 0, popular: 0, unreached: 0, stoppedEarly: false, ...(dryRun ? { picks: [] } : {}) };
  if (!dryRun && !fcmConfigured()) return report;

  const categories = await prisma.category.findMany({ select: { id: true, name: true, parentId: true } });
  const byId = new Map<string, Category>(categories.map((c) => [c.id, c]));
  const blockedCats = blockedCategoryIdSet(categories);
  const blockedProducts = blockedProductIdList() ?? [];
  const popularPool = ((await readSnapshotNow<HeroProduct[]>("hero-pool", "current")) ?? []).filter(
    (p) => p.imageUrl && !(p.categoryId && blockedCats.has(p.categoryId)) && !blockedProducts.includes(p.id),
  );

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
    const sent = await prisma.$queryRaw<{ productId: number; sentAt: Date; categoryId: string | null }[]>`
      SELECT n."productId", n."sentAt", p."categoryId"
      FROM "ProductNotice" n LEFT JOIN "Product" p ON p."id" = n."productId"
      WHERE n."userId" = ${userId}
      ORDER BY n."sentAt" DESC
      LIMIT 500`;
    const signals = await prisma.$queryRaw<{ productId: number; categoryId: string | null; weight: number; ageDays: number }[]>`
      SELECT v."productId", p."categoryId", ${WEIGHT.viewed}::int AS weight, (EXTRACT(EPOCH FROM (now() - v."viewedAt")) / 86400)::float8 AS "ageDays"
      FROM "ProductView" v JOIN "Product" p ON p."id" = v."productId"
      WHERE v."userId" = ${userId} AND v."viewedAt" > now() - make_interval(days => ${SIGNAL_DAYS}::int)
      UNION ALL
      SELECT f."productId", p."categoryId", ${WEIGHT.saved}::int, (EXTRACT(EPOCH FROM (now() - f."createdAt")) / 86400)::float8
      FROM "ProductFavourite" f JOIN "Product" p ON p."id" = f."productId"
      WHERE f."userId" = ${userId}
      UNION ALL
      SELECT i."productId", p."categoryId", ${WEIGHT.asked}::int, (EXTRACT(EPOCH FROM (now() - i."createdAt")) / 86400)::float8
      FROM "Inquiry" i JOIN "Product" p ON p."id" = i."productId"
      WHERE i."userId" = ${userId} AND i."productId" IS NOT NULL`;

    const exclude = [...new Set([...signals.map((s) => s.productId), ...sent.map((s) => s.productId), ...blockedProducts])];
    const ranked = rankCategories(
      signals.map((s): Signal => ({ categoryId: s.categoryId, weight: Number(s.weight), ageDays: Number(s.ageDays) })),
    ).filter((c) => !blockedCats.has(c));
    const last = sent[0] ?? null;

    let pick: Pick | null = null;
    let matched = ranked.length > 0;
    if (matched && isDue(last?.sentAt ?? null, true, now)) {
      pick = await matchedPick(categoryOrder(ranked, last?.categoryId ?? null), exclude, byId, blockedCats);
    }
    if (!pick) {
      matched = false;
      if (!isDue(last?.sentAt ?? null, ranked.length > 0, now)) {
        report.notDue++;
        continue;
      }
      const left = popularPool.filter((p) => !exclude.includes(p.id));
      const p = left.length ? left[crypto.randomInt(left.length)] : null;
      pick = p ? { id: p.id, name: p.name, imageUrl: p.imageUrl!, categoryId: p.categoryId } : null;
    }
    if (!pick) {
      report.nothing++;
      continue;
    }

    if (dryRun) {
      report.picks!.push({ matched, productId: pick.id, categoryId: pick.categoryId });
      if (matched) report.matched++;
      else report.popular++;
      continue;
    }

    const gap = matched ? MATCHED_GAP_HOURS : POPULAR_GAP_HOURS;
    const claim = crypto.randomUUID();
    const claimed = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "ProductNotice" ("id", "userId", "productId", "matched", "sentAt")
      SELECT ${claim}, ${userId}, ${pick.id}, ${matched}, now()
      WHERE NOT EXISTS (
        SELECT 1 FROM "ProductNotice" WHERE "userId" = ${userId} AND "sentAt" > now() - make_interval(hours => ${gap}::int)
      )
      RETURNING "id"`;
    if (!claimed.length) {
      report.notDue++;
      continue;
    }

    const tokens = await pushTokensOf(userId);
    const text = productNewsText({ productName: pick.name, categoryName: pick.categoryId ? (byId.get(pick.categoryId)?.name ?? null) : null, matched });
    const image = getCdnUrl(pick.imageUrl, 720) ?? undefined;
    const outcomes = await Promise.all(
      tokens.map((token) =>
        sendPush(token, {
          title: text.title,
          body: text.body,
          image,
          data: { kind: "product", productId: String(pick.id) },
          // One suggestion at a time on a phone: the next replaces it.
          tag: "product",
          channel: ANDROID_PRODUCTS_CHANNEL,
          priority: "NORMAL",
          ttl: "86400s",
        }),
      ),
    );
    const gone = tokens.filter((_, i) => outcomes[i] === "gone");
    if (gone.length) await forgetPushTokens(gone);
    if (outcomes.some((o) => o === "sent")) {
      report.sent++;
      if (matched) report.matched++;
      else report.popular++;
    } else {
      await prisma.$executeRaw`DELETE FROM "ProductNotice" WHERE "id" = ${claim}`;
      report.unreached++;
    }
  }
  console.info(
    `product news${dryRun ? " (dry run)" : ""}: ${report.accounts} accounts, ${report.sent} sent (${report.matched} matched, ${report.popular} popular), ${report.notDue} not due, ${report.nothing} nothing to suggest, ${report.unreached} unreached${report.stoppedEarly ? ", stopped early" : ""}`,
  );
  return report;
}

/** A product from the customer's categories in turn; for each, then one beside it (the same parent), then its parent. */
async function matchedPick(order: string[], exclude: number[], byId: Map<string, Category>, blocked: Set<string>): Promise<Pick | null> {
  for (const categoryId of order) {
    const own = await pickIn([categoryId], exclude);
    if (own) return own;
    const parentId = byId.get(categoryId)?.parentId ?? null;
    if (parentId) {
      const siblings = [...byId.values()].filter((c) => c.parentId === parentId && c.id !== categoryId && !blocked.has(c.id)).map((c) => c.id);
      // A few of them, each on its own, rather than one random over every product of the branch.
      for (const sibling of shuffled(siblings).slice(0, 4)) {
        const beside = await pickIn([sibling], exclude);
        if (beside) return beside;
      }
      if (!blocked.has(parentId)) {
        const parent = await pickIn([parentId], exclude);
        if (parent) return parent;
      }
    }
  }
  return null;
}

async function pickIn(categoryIds: string[], exclude: number[]): Promise<Pick | null> {
  const rows = await prisma.$queryRaw<Pick[]>`
    SELECT p."id", p."name", p."imageUrl", p."categoryId"
    FROM "Product" p
    WHERE p."categoryId" = ANY(${categoryIds}::text[])
      AND p."isBlockedName" = false
      AND p."imageUrl" IS NOT NULL AND p."imageUrl" <> ''
      AND NOT (p."id" = ANY(${exclude}::int[]))
    ORDER BY random()
    LIMIT 1`;
  return rows[0] ?? null;
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
