'use server';

import { z } from 'zod';

import { requireOwner } from '@/server/auth/owner';
import { NotFoundError } from '@/server/db/finance/errors';
import { bulkUpdateCategory } from '@/server/db/finance/transactions';
import { revalidateTransactionSurfaces } from '../revalidate';
import type { BulkActionResult } from './action-result';

/**
 * The review queue's one action of its own: bulk category assignment. Begins
 * with `await requireOwner()` — see account-actions.ts for why that cannot be
 * delegated to a layout.
 *
 * Single-row category and type edits come from `transactions/actions.ts`. This
 * file used to carry word-for-word copies of both, which is how two pages
 * end up behaving differently for the same edit.
 *
 * Always remembers the merchants (`rememberMerchant: true`): a category the
 * owner picks by hand teaches future imports, on every page — the one learning
 * rule since 2026-11-30, replacing a per-row "Remember" checkbox here and a
 * different mechanism on Transactions. See docs/FINANCE.md.
 */

const transactionIdSchema = z.string().uuid();
const categoryIdSchema = z.string().uuid();

export async function bulkUpdateCategoryAction(
  transactionIds: readonly string[],
  categoryId: string,
): Promise<BulkActionResult> {
  const owner = await requireOwner();

  try {
    const ids = z.array(transactionIdSchema).min(1).parse(transactionIds);
    const updatedCount = await bulkUpdateCategory(
      owner.userId,
      ids,
      categoryIdSchema.parse(categoryId),
      true,
    );
    revalidateTransactionSurfaces();
    return { ok: true, updatedCount };
  } catch (error) {
    if (error instanceof NotFoundError) return { ok: false, error: error.message };
    throw error;
  }
}
