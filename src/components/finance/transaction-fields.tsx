'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { StickyNote } from 'lucide-react';
import { useState } from 'react';

import { CategoryIcon } from '@/components/finance/category-icon';
import { InlineEditText } from '@/components/finance/inline-edit-text';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  MANUAL_TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type ManualTransactionType,
  takesCategory,
} from '@/server/finance/classify/manual';
import { resolveCategoryAppearance } from '@/server/finance/category-appearance';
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

/**
 * A picker that reads as plain text until it is pointed at — the owner asked
 * for the tables to be "simple and easy to look at" (2026-11-30), and a column
 * of bordered boxes on every row is the opposite. The border appears on hover
 * and focus, so it is still obviously a control.
 */
const QUIET_TRIGGER =
  'border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-input data-[state=open]:border-input dark:bg-transparent';

export interface CategoryOption {
  readonly id: string;
  readonly name: string;
  readonly archivedAt?: Date | string | null;
  /** For the category's icon and color — see `category-appearance.ts`. */
  readonly sortOrder?: number;
  readonly icon?: string | null;
  readonly color?: string | null;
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
  showHint = true,
  disabled = false,
}: {
  readonly value: string | null;
  readonly transactionType: string;
  readonly categories: readonly CategoryOption[];
  readonly onChange: (categoryId: string | null) => void;
  readonly ariaLabel: string;
  readonly needsCategory?: boolean;
  /** The "Needs a category" line under the picker. Off where a Status column already says it. */
  readonly showHint?: boolean;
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
          className={cn(
            'h-8 w-40',
            QUIET_TRIGGER,
            needsCategory && 'border-amber-500 dark:border-amber-400',
          )}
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
              <span className="flex min-w-0 items-center gap-2">
                <CategoryIcon appearance={resolveCategoryAppearance(category)} size="xs" />
                <span className="truncate">
                  {category.archivedAt ? `${category.name} (archived)` : category.name}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {needsCategory && showHint ? (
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
 * `automaticValue` adds an "Automatic" choice — the import review screen only,
 * where a row's type is not decided until commit and picking a type by hand is
 * an override the owner must be able to take back. `automaticLabel` is what
 * Automatic currently resolves to ("Expense", "Card payment"): the column shows
 * the real type, marked "auto", instead of the word Automatic on every row,
 * which said nothing.
 */
export function TypePicker({
  value,
  onChange,
  ariaLabel,
  automaticValue,
  automaticLabel = 'Automatic',
  disabled = false,
}: {
  readonly value: string;
  readonly onChange: (transactionType: string) => void;
  readonly ariaLabel: string;
  /** The sentinel the "Automatic" item carries, when that item is offered. */
  readonly automaticValue?: string;
  /** What Automatic resolves to right now, e.g. "Expense". */
  readonly automaticLabel?: string;
  readonly disabled?: boolean;
}): React.ReactElement {
  const known =
    value === automaticValue || (MANUAL_TRANSACTION_TYPES as readonly string[]).includes(value);

  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={ariaLabel} className={cn('h-8 w-36', QUIET_TRIGGER)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {automaticValue === undefined ? null : (
          <SelectItem value={automaticValue}>
            {automaticLabel}
            <span className="text-muted-foreground text-xs">auto</span>
          </SelectItem>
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

/**
 * The merchant: a short, clean name (click to rename it — remembered for the
 * whole merchant), with the bank's own text underneath, small and grey.
 *
 * Both lines WRAP to at most two lines rather than cutting off: the owner
 * could not read "ONLINE SCHEDULED TRANSFER TC" (2026-11-30). Renaming to an
 * empty name goes back to the automatic one, so a bad rename is never stuck.
 */
export function MerchantCell({
  displayName,
  rawText,
  onRename,
  ariaLabel,
}: {
  readonly displayName: string;
  readonly rawText: string | null;
  readonly onRename: (name: string) => void;
  readonly ariaLabel: string;
}): React.ReactElement {
  return (
    // `whitespace-normal` overrides the table cell's `whitespace-nowrap`
    // (shadcn's default), which otherwise wins over `line-clamp` and cut the
    // bank text to one line mid-word.
    <div className="max-w-64 min-w-40 whitespace-normal">
      <InlineEditText
        value={displayName}
        onSave={onRename}
        ariaLabel={ariaLabel}
        placeholder="(no name)"
        wrap
      />
      {rawText ? (
        <div className="text-muted-foreground line-clamp-2 text-xs break-words" title={rawText}>
          {rawText}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A note, out of the way until it exists: a faint icon on rows without one,
 * the note itself (one short line) on rows with one. Clicking either opens a
 * field; Enter or leaving the field saves, Escape cancels, and clearing the
 * text removes the note.
 */
export function NoteField({
  value,
  onSave,
  ariaLabel,
  disabled = false,
}: {
  readonly value: string | null;
  readonly onSave: (note: string) => void;
  readonly ariaLabel: string;
  readonly disabled?: boolean;
}): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const note = value ?? '';

  if (editing) {
    return (
      <Input
        defaultValue={note}
        aria-label={ariaLabel}
        autoFocus
        className="h-8 w-48"
        onBlur={(event) => {
          setEditing(false);
          const next = event.target.value.trim();
          if (next !== note) onSave(next);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setEditing(false);
        }}
      />
    );
  }

  return (
    <button
      type="button"
      aria-label={note ? `${ariaLabel}: ${note}` : ariaLabel}
      title={note || 'Add a note'}
      disabled={disabled}
      onClick={() => setEditing(true)}
      className={cn(
        'hover:bg-muted/50 flex max-w-48 items-center gap-1.5 rounded-md px-1 py-1 text-left text-xs',
        note ? 'text-muted-foreground' : 'text-muted-foreground/50 hover:text-muted-foreground',
      )}
    >
      <StickyNote className="size-3.5 shrink-0" aria-hidden />
      {note ? <span className="truncate">{note}</span> : null}
    </button>
  );
}
