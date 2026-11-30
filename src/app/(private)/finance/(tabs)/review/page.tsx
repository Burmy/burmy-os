import { redirect } from 'next/navigation';

import { requireOwner } from '@/server/auth/owner';

/**
 * Review was folded into Transactions on 2026-11-30, at the owner's request:
 * its whole content — the transactions that need a category — is Transactions'
 * "Needs category" filter, which gained Review's bulk assignment. An old link
 * or bookmark lands on that filter instead of a 404.
 *
 * `requireOwner()` first anyway: every page under `(private)` refuses an
 * unauthenticated request itself (CLAUDE.md), and a redirect that told an
 * anonymous visitor where the ledger lives would be a small leak for no gain.
 */
export default async function ReviewRedirect(): Promise<never> {
  await requireOwner();
  redirect('/finance/transactions?status=needs_review');
}
