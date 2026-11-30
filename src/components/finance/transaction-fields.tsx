'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  MANUAL_TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type ManualTransactionType,
  takesCategory,
} from '@/server/finance/classify/manual';
import { cents, format } from '@/server/finance/money';

/**
 * The three fields every Finance table edits per transaction — its amount (read
 * only), its category and its type — in ONE place.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Transactions, Review, the Monthly drill-down and the import review screen each
 * used to build these from raw `Select`s, four times over. They drifted the way
 * copies do: one listed archived categories, one did not; one handled a
 * legacy `adjustment` row, three did not; all four offered a category on a card
 * payment, where it does nothing. The rules now live here once.
 *
 * Presentation only: no data fetching, no Server Actions, no money arithmetic
 * (`TransactionAmount` formats one already-stored value).
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * One transaction's own amount, read the way a person reads a statement: money
 * in is green with a `+`, money out is plain.
 *
 * Stored amounts are positive for money OUT (docs/FINANCE.md, "Money"), so a
 * $55 Zelle deposit is stored -5500 and used to render as "-$55.00" — which
 * reads as losing $55. This flips nothing in storage; it only chooses words.
 *
 * For a SINGLE transaction row only. A pre-summed total is not a transaction
 * and keeps its own formatting — see the `formatInflow` gotcha in CLAUDE.md.
 */
export function TransactionAmount({
  amountCents,
  className,
}: {
  readonly amountCents: number;
  readonly className?: string;
}): React.ReactElement {
  const inflow = amountCents < 0;
  return (
    <span
      className={cn(
        'tabular block text-right whitespace-nowrap',
        inflow && 'text-green-700 dark:text-green-400',
        className,
      )}
    >
      {inflow ? `+${format(cents(-amountCents))}` : format(cents(amountCents))}
    </span>
  );
}

export interface CategoryOption {
  readonly id: string;
  readonly name: string;
  readonly archivedAt?: Date | string | null;
}

/**
 * The category picker — or a dash, for a type that takes no category.
 *
 * A transfer or card payment is in no total, so a category on one does nothing
 * (`takesCategory`). Showing "Uncategorized" there made correct rows look
 * unfinished, which is the question that prompted this file.
 *
 * `needsCategory` marks the row the review queue is waiting on: an expense,
 * refund or investment with no category, which every Monthly number leaves out
 * until it gets one.
 */
export function CategoryPicker({
  value,
  transactionType,
  categories,
  onChange,
  ariaLabel,
  needsCategory = false,
  disabled = false,
}: {
  readonly value: string | null;
  readonly transactionType: string;
  readonly categories: readonly CategoryOption[];
  readonly onChange: (categoryId: string | null) => void;
  readonly ariaLabel: string;
  readonly needsCategory?: boolean;
  readonly disabled?: boolean;
}): React.ReactElement {
  if (!takesCategory(transactionType)) {
    return (
      <span
        className="text-muted-foreground block px-3 text-sm"
        title="Card payments and transfers aren't counted in any total, so they don't take a category."
      >
        —
      </span>
    );
  }

  return (
    <div className="space-y-1">
      <Select
        value={value ?? 'none'}
        disabled={disabled}
        onValueChange={(next) => onChange(next === 'none' ? null : next)}
      >
        <SelectTrigger
          aria-label={ariaLabel}
          className={cn('h-8 w-40', needsCategory && 'border-amber-500 dark:border-amber-400')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {/* Income needs no category to be counted, so "None" there is a
              finished state; anywhere else it is the thing to fix. */}
          <SelectItem value="none">
            {transactionType === 'income' ? 'None' : 'Uncategorized'}
          </SelectItem>
          {categories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {category.archivedAt ? `${category.name} (archived)` : category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {needsCategory ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">Needs a category</p>
      ) : null}
    </div>
  );
}

/**
 * The type picker. Offers `MANUAL_TRANSACTION_TYPES` only; a row already
 * carrying a type outside that list (an old `fee` or `adjustment`) shows it as
 * a disabled current value rather than rendering a blank trigger.
 *
 * `automaticLabel` adds an "Automatic" choice — the import review screen only,
 * where a row's type is not decided until commit and picking a type by hand is
 * an override the owner must be able to take back.
 */
export function TypePicker({
  value,
  onChange,
  ariaLabel,
  automaticValue,
  disabled = false,
}: {
  readonly value: string;
  readonly onChange: (transactionType: string) => void;
  readonly ariaLabel: string;
  /** The sentinel the "Automatic" item carries, when that item is offered. */
  readonly automaticValue?: string;
  readonly disabled?: boolean;
}): React.ReactElement {
  const known =
    value === automaticValue || (MANUAL_TRANSACTION_TYPES as readonly string[]).includes(value);

  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={ariaLabel} className="h-8 w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {automaticValue === undefined ? null : (
          <SelectItem value={automaticValue}>Automatic</SelectItem>
        )}
        {known ? null : (
          <SelectItem value={value} disabled>
            {TRANSACTION_TYPE_LABELS[value] ?? value}
          </SelectItem>
        )}
        {MANUAL_TRANSACTION_TYPES.map((type: ManualTransactionType) => (
          <SelectItem key={type} value={type}>
            {TRANSACTION_TYPE_LABELS[type]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
