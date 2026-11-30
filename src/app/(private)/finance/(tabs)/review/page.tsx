import type { Metadata } from 'next';

import { ReviewQueue } from '@/features/finance/review/review-queue';
import { requireOwner } from '@/server/auth/owner';
import { listCategories } from '@/server/db/finance/categories';
import { listTransactionsForReview } from '@/server/db/finance/transactions';

export const metadata: Metadata = { title: 'Review — Burmy' };

/**
 * The worklist: every transaction that needs a category, and nothing else (see
 * `ReviewQueue`). No search params — it used to take status/category/type
 * filters, which made it a second copy of the Transactions ledger. An old link
 * carrying them still loads; they are simply ignored.
 */
export default async function ReviewPage(): Promise<React.ReactElement> {
  const owner = await requireOwner();

  const [transactions, categories] = await Promise.all([
    listTransactionsForReview(owner.userId, { status: 'needs_review' }),
    listCategories(owner.userId),
  ]);

  return (
    <div className="space-y-8">
      <ReviewQueue transactions={transactions} categories={categories} />
    </div>
  );
}
