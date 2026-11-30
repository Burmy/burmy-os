/**
 * The input for the Recurring tab: the last ~13 months of spending, named as
 * the rest of the app names it. Detection itself is pure
 * (`server/finance/recurring.ts`).
 */

import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';

import { getDb } from '@/server/db';
import { financeCategories, financeTransactions } from '@/server/db/schema';
import { merchantKeyFrom } from '@/server/finance/merchant';
import { type RecurringCharge, addDays, detectRecurring } from '@/server/finance/recurring';
import { withDisplayNames } from './merchant-memory';

/** Long enough to see a yearly charge twice. */
const LOOKBACK_DAYS = 400;

export interface RecurringResult {
  readonly charges: RecurringCharge[];
  /** The newest date the ledger reaches — what "upcoming" and "stopped" are measured from. Null with no data. */
  readonly asOf: string | null;
}

export async function getRecurringCharges(ownerId: string): Promise<RecurringResult> {
  const [newest] = await getDb()
    .select({ date: sql<string | null>`max(${financeTransactions.transactionDate})::text` })
    .from(financeTransactions)
    .where(eq(financeTransactions.ownerId, ownerId));

  const asOf = newest?.date ?? null;
  if (asOf === null) return { charges: [], asOf: null };

  const rows = await getDb()
    .select({
      transactionDate: financeTransactions.transactionDate,
      amountCents: financeTransactions.amountCents,
      normalizedMerchant: financeTransactions.normalizedMerchant,
      originalDescription: financeTransactions.originalDescription,
      categoryName: financeCategories.name,
    })
    .from(financeTransactions)
    .leftJoin(financeCategories, eq(financeCategories.id, financeTransactions.categoryId))
    .where(
      and(
        eq(financeTransactions.ownerId, ownerId),
        // Spending only. A transfer or card payment repeats monthly too, but it
        // is the owner's own money moving — not a bill.
        eq(financeTransactions.transactionType, 'expense'),
        inArray(financeTransactions.reviewStatus, ['confirmed', 'auto']),
        gte(financeTransactions.transactionDate, addDays(asOf, -LOOKBACK_DAYS)),
      ),
    )
    .orderBy(desc(financeTransactions.transactionDate));

  const named = await withDisplayNames(ownerId, rows);
  const charges = detectRecurring(
    named.map((row) => ({
      transactionDate: row.transactionDate,
      amountCents: row.amountCents,
      merchantKey: merchantKeyFrom(row.normalizedMerchant ?? row.originalDescription),
      displayName: row.displayName,
      categoryName: row.categoryName,
    })),
    asOf,
  );

  return { charges, asOf };
}
