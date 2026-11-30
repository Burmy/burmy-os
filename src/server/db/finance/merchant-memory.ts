/**
 * Owner-scoped READS of `finance_merchant_memory` — "what did I confirm for
 * this merchant before?"
 *
 * The write side (`upsertMerchantMemory`) lives inline in
 * `imports.ts`'s `commitImport()`, not here — it only ever runs inside that
 * function's already-open transaction, and M5 established the precedent of
 * not sharing a query across `Db` and a `Db['transaction']` callback's `tx`:
 * Drizzle's transaction type does not collapse into a small structural
 * interface, and duplicating one short query is cheaper than fighting that.
 * This file's `getDb()`-based read is used only at staging, outside any
 * transaction, so it has no such constraint.
 */

import { and, eq, inArray } from 'drizzle-orm';

import { getDb } from '@/server/db';
import { financeMerchantMemory } from '@/server/db/schema';
import { merchantKeyFrom } from '@/server/finance/merchant';
import { displayMerchantName } from '@/server/finance/merchant-display';

export interface MerchantMemoryEntry {
  readonly categoryId: string | null;
  readonly confirmedCount: number;
}

/**
 * Bulk lookup for an entire staged import at once, rather than one query per
 * row — an import can carry dozens of distinct merchants.
 */
export async function getMerchantMemoryForKeys(
  ownerId: string,
  merchantKeys: readonly string[],
): Promise<Map<string, MerchantMemoryEntry>> {
  if (merchantKeys.length === 0) return new Map();

  const rows = await getDb()
    .select({
      merchantKey: financeMerchantMemory.merchantKey,
      categoryId: financeMerchantMemory.categoryId,
      confirmedCount: financeMerchantMemory.confirmedCount,
    })
    .from(financeMerchantMemory)
    .where(
      and(
        eq(financeMerchantMemory.ownerId, ownerId),
        inArray(financeMerchantMemory.merchantKey, merchantKeys),
      ),
    );

  return new Map(
    rows.map((row) => [row.merchantKey, { categoryId: row.categoryId, confirmedCount: row.confirmedCount }]),
  );
}

/**
 * The owner's own names for merchants (`display_name`), by merchant key.
 * Keys with no name are simply absent from the map.
 */
export async function getMerchantDisplayNames(
  ownerId: string,
  merchantKeys: readonly string[],
): Promise<Map<string, string>> {
  const keys = [...new Set(merchantKeys.filter((key) => key !== ''))];
  if (keys.length === 0) return new Map();

  const rows = await getDb()
    .select({ merchantKey: financeMerchantMemory.merchantKey, displayName: financeMerchantMemory.displayName })
    .from(financeMerchantMemory)
    .where(and(eq(financeMerchantMemory.ownerId, ownerId), inArray(financeMerchantMemory.merchantKey, keys)));

  const names = new Map<string, string>();
  for (const row of rows) if (row.displayName) names.set(row.merchantKey, row.displayName);
  return names;
}

/**
 * The name shown for each row: the owner's name for its merchant if they gave
 * one, else the automatic short name (`displayMerchantName`). One query for
 * the whole list, keyed exactly as merchant memory is (`merchantKeyFrom` of
 * the stored `normalized_merchant`).
 */
export async function withDisplayNames<
  T extends { readonly normalizedMerchant: string | null; readonly originalDescription: string },
>(ownerId: string, rows: readonly T[]): Promise<(T & { readonly displayName: string })[]> {
  const keyOf = (row: T): string => merchantKeyFrom(row.normalizedMerchant ?? row.originalDescription);
  const names = await getMerchantDisplayNames(ownerId, rows.map(keyOf));
  return rows.map((row) => ({
    ...row,
    displayName: names.get(keyOf(row)) ?? displayMerchantName(row.normalizedMerchant, row.originalDescription),
  }));
}

/**
 * Name a merchant — every past and future transaction from it shows `name`.
 * `null` (or blank) goes back to the automatic short name.
 *
 * Writes ONLY `display_name`. A memory row created here carries no category,
 * which staging reads as "nothing to suggest" (see `getMerchantMemoryForKeys`'
 * caller), so naming a merchant never categorizes anything.
 */
export async function renameMerchant(ownerId: string, merchantKey: string, name: string | null): Promise<void> {
  if (merchantKey === '') return;
  const displayName = name?.trim() ? name.trim() : null;

  await getDb()
    .insert(financeMerchantMemory)
    .values({ ownerId, merchantKey, displayName })
    .onConflictDoUpdate({
      target: [financeMerchantMemory.ownerId, financeMerchantMemory.merchantKey],
      set: { displayName },
    });
}
