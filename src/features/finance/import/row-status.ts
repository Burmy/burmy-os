import type { StatusTone } from '@/components/ui/status-badge';
import type { FinanceImportRowView } from '@/server/db/finance/imports';
import { needsCategory, takesCategory } from '@/server/finance/classify/manual';

/**
 * The import review screen's row groups.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Five, each answering "what will happen to this row when I press Import?":
 *
 *   ready       imported, and counted
 *   attention   imported, but left out of every total until it has a category
 *   notCounted  imported, never counted — a card payment or transfer
 *   duplicate   not imported — already in your history
 *   skipped     not imported — you unticked it, or it could not be read
 *
 * Until 2026-11-30 a card payment and a row the owner had unticked shared one
 * "Excluded" group, though one IS imported and the other is not; and an income
 * row with no category sat under "Needs attention" though income needs no
 * category and committed as resolved. Both are fixed by asking the same
 * question the commit asks — `needsCategory` and `takesCategory` — rather
 * than a separate guess.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export type RowBucket = 'ready' | 'attention' | 'notCounted' | 'duplicate' | 'skipped';

export const BUCKET_LABELS: Record<RowBucket, string> = {
  ready: 'Ready',
  attention: 'Needs category',
  notCounted: 'Not counted',
  duplicate: 'Duplicate',
  skipped: 'Not importing',
};

export const BUCKET_TONE: Record<RowBucket, StatusTone> = {
  ready: 'positive',
  attention: 'attention',
  notCounted: 'neutral',
  duplicate: 'muted',
  skipped: 'muted',
};

/**
 * The type this row will commit as, as far as the screen can know before
 * commit: the owner's pick, else the staging preview (transfer/card payment),
 * else expense or income by sign — the same order `classifyRow` applies.
 * `null` for a row with no amount (a parse failure).
 */
export function effectiveType(row: FinanceImportRowView): string | null {
  if (row.suggestedType !== null) return row.suggestedType;
  if (row.amountCents === null) return null;
  return row.amountCents < 0 ? 'income' : 'expense';
}

/**
 * Checked in this order deliberately: a parse failure or an exclude decision
 * settles the row (it will not become a transaction) whatever category or type
 * it carries — checking category first would put an unticked row under
 * "Needs category".
 */
export function rowBucket(row: FinanceImportRowView): RowBucket {
  if (row.parseError !== null) return 'skipped';
  if (row.decision === 'exclude') return row.decisionOverridden ? 'skipped' : 'duplicate';

  const type = effectiveType(row);
  if (type !== null && !takesCategory(type)) return 'notCounted';
  if (type === null || needsCategory(row.categoryId, type)) return 'attention';
  return 'ready';
}

/** Truthful, derived from the row's own state — never a fixed string per bucket. */
export function rowReason(row: FinanceImportRowView, bucket: RowBucket): string {
  if (row.parseError !== null) return `Can't read this row — ${row.parseError}`;
  switch (bucket) {
    case 'ready':
      if (row.categoryId === null) return 'Ready — income';
      return row.categorizationSource === 'manual' ? 'Ready — category selected' : 'Ready — auto-categorized';
    case 'attention':
      return 'Needs a category';
    case 'notCounted':
      return effectiveType(row) === 'transfer' ? 'Not counted — transfer' : 'Not counted — card payment';
    case 'duplicate':
      return 'Duplicate — already imported';
    case 'skipped':
      return 'Not importing';
  }
}
