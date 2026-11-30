import Link from 'next/link';

import { CategoryIcon } from '@/components/finance/category-icon';
import { EmptyState } from '@/components/finance/empty-state';
import { formatPercent } from '@/components/finance/format-percent';
import {
  type CategoryAppearance,
  NEUTRAL_APPEARANCE,
} from '@/server/finance/category-appearance';
import type { CategoryAmount } from '@/server/finance/dashboard';
import { cents, format } from '@/server/finance/money';

/**
 * Spending by category as plain rows: icon, name, a bar, the amount and its
 * share. HTML rather than a Recharts bar chart since 2026-11-30, so each row
 * can carry the category's icon and be a link to exactly those transactions,
 * and so the numbers are always printed rather than hidden in a tooltip.
 *
 * Each bar wears its CATEGORY's color (it used to be colored by rank, so
 * "Food" changed color whenever it moved up or down the list). Bars are scaled
 * to the largest row, not to 100%, so the top category fills the width.
 *
 * A category whose refunds beat its charges (net negative) is listed with no
 * bar: a bar cannot be shorter than nothing.
 */
export function CategoryBreakdownChart({
  categories,
  appearances,
  hrefFor,
  emptyMessage = 'No spending recorded this month.',
}: {
  readonly categories: readonly CategoryAmount[];
  readonly appearances: Readonly<Record<string, CategoryAppearance>>;
  /** Where clicking a row goes — that category's transactions for the same period. */
  readonly hrefFor: (categoryId: string | null) => string;
  readonly emptyMessage?: string;
}): React.ReactElement {
  if (categories.length === 0) return <EmptyState>{emptyMessage}</EmptyState>;

  const max = Math.max(1, ...categories.map((category) => category.amountCents));

  return (
    <ul className="space-y-0.5">
      {categories.map((category) => {
        const appearance = category.categoryId
          ? (appearances[category.categoryId] ?? NEUTRAL_APPEARANCE)
          : NEUTRAL_APPEARANCE;
        const width = category.amountCents > 0 ? Math.max(1, (category.amountCents / max) * 100) : 0;
        return (
          <li key={category.categoryId ?? 'uncategorized'}>
            <Link
              href={hrefFor(category.categoryId)}
              className="hover:bg-muted/60 focus-visible:bg-muted/60 grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-1.5 text-sm outline-none"
              title={`${category.txnCount} transaction${category.txnCount === 1 ? '' : 's'}`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <CategoryIcon appearance={appearance} />
                <span className="truncate">{category.name}</span>
              </span>
              <span className="bg-muted/50 h-2.5 overflow-hidden rounded-full" aria-hidden="true">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${width}%`, backgroundColor: appearance.color }}
                />
              </span>
              <span className="tabular flex items-baseline gap-2 text-right whitespace-nowrap">
                <span>{format(cents(category.amountCents))}</span>
                <span className="text-muted-foreground w-10 text-xs">
                  {formatPercent(category.percentOfExpenses)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
