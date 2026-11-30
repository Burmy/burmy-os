'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { CategoryPicker, MerchantCell, TransactionAmount, TypePicker } from '@/components/finance/transaction-fields';
import { formatHumanDate } from '@/lib/format-date';
import type { FinanceCategory } from '@/server/db/finance/categories';
import type { ReviewTransaction } from '@/server/db/finance/transactions';
import { type ManualTransactionType, needsCategory, takesCategory } from '@/server/finance/classify/manual';
import { displayMerchantName } from '@/server/finance/merchant-display';
import {
  updateTransactionCategoryAction,
  updateTransactionMerchantAction,
  updateTransactionTypeAction,
} from '../transactions/actions';
import { bulkUpdateCategoryAction } from './actions';

/**
 * Review: the transactions that need a category, and nothing else.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Until 2026-11-30 this page also browsed Auto-classified and Confirmed rows,
 * with category/type filters and status chips — a second copy of the
 * Transactions ledger with slightly different controls. The owner asked for it
 * to be simple, so it is now a worklist with one purpose: every row here is
 * missing from every Monthly number until it gets a category. Fix one and it
 * leaves the list on the next refresh. Browsing belongs to Transactions.
 *
 * A row can also leave by becoming a card payment or transfer (they take no
 * category), which is why the type picker stays.
 *
 * No "Remember for future imports" checkbox: a category picked by hand always
 * teaches future imports now, on every page (see `transactions/actions.ts`).
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function ReviewQueue({
  transactions,
  categories,
}: {
  readonly transactions: readonly ReviewTransaction[];
  readonly categories: readonly FinanceCategory[];
}): React.ReactElement {
  const router = useRouter();

  const [rows, setRows] = useState(transactions);
  // Tracks the last `transactions` prop this was synced from, so the resync
  // runs DURING render (React's pattern for "adjust state when a prop
  // changes") rather than in an effect — see CLAUDE.md.
  const [syncedFrom, setSyncedFrom] = useState(transactions);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('');
  const [pending, startTransition] = useTransition();

  if (transactions !== syncedFrom) {
    setSyncedFrom(transactions);
    setRows(transactions);
    setSelected(new Set());
  }

  const remaining = rows.filter((row) => needsCategory(row.categoryId, row.transactionType)).length;

  function changeCategory(row: ReviewTransaction, categoryId: string | null): void {
    const previous = row.categoryId;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, categoryId } : r)));

    startTransition(async () => {
      const result = await updateTransactionCategoryAction(row.id, categoryId, true);
      if (!result.ok) {
        toast.error(result.error);
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, categoryId: previous } : r)));
        return;
      }
      toast.success('Updated');
      router.refresh();
    });
  }

  function changeType(row: ReviewTransaction, transactionType: ManualTransactionType): void {
    const previous = { transactionType: row.transactionType, categoryId: row.categoryId };
    const categoryId = takesCategory(transactionType) ? row.categoryId : null;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, transactionType, categoryId } : r)));

    startTransition(async () => {
      const result = await updateTransactionTypeAction(row.id, transactionType);
      if (!result.ok) {
        toast.error(result.error);
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...previous } : r)));
        return;
      }
      toast.success(
        row.counterpartAccountName ? 'Updated — the linked transaction was unlinked and reset too' : 'Updated',
      );
      router.refresh();
    });
  }

  /** Renames the merchant (remembered) — see `updateTransactionMerchant`. Blank goes back to the automatic name. */
  function renameMerchant(row: ReviewTransaction, name: string): void {
    if (name === row.displayName) return;
    const sameMerchant = (r: ReviewTransaction): boolean => r.normalizedMerchant === row.normalizedMerchant;
    setRows((prev) =>
      prev.map((r) =>
        sameMerchant(r) ? { ...r, displayName: name || displayMerchantName(r.normalizedMerchant, r.originalDescription) } : r,
      ),
    );
    startTransition(async () => {
      const result = await updateTransactionMerchantAction(row.id, name);
      if (!result.ok) toast.error(result.error);
    });
  }

  function applyBulk(): void {
    if (!bulkCategoryId || selected.size === 0) return;
    const ids = [...selected];

    startTransition(async () => {
      const result = await bulkUpdateCategoryAction(ids, bulkCategoryId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.updatedCount} transaction${result.updatedCount === 1 ? '' : 's'} updated`);
      setSelected(new Set());
      setBulkCategoryId('');
      router.refresh();
    });
  }

  function toggleSelected(id: string, checked: boolean): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <div className="space-y-8">
      {/* Owned here, not by the page: the count is the number of rows still
          needing a category, which falls as the owner fixes them. */}
      <PageHeader
        title="Review"
        {...(remaining === 0
          ? {}
          : { meta: <span>{`${remaining} transaction${remaining === 1 ? '' : 's'} need a category`}</span> })}
      />

      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nothing to review. Every transaction is counted in your Monthly totals.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            These aren&apos;t counted in any Monthly total until they have a category.
          </p>

          {selected.size > 0 ? (
            <div className="bg-muted/50 flex items-center gap-2 rounded-md p-3 text-sm">
              <span>{selected.size} selected</span>
              <Select value={bulkCategoryId} onValueChange={setBulkCategoryId}>
                <SelectTrigger aria-label="Category for selected transactions" className="h-8 w-48">
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={!bulkCategoryId || pending} onClick={applyBulk}>
                Set category for {selected.size}
              </Button>
            </div>
          ) : null}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={selected.size === rows.length}
                    onChange={(event) =>
                      setSelected(event.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
                    }
                  />
                </TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Merchant</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const rowName = row.displayName || row.originalDescription;
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Select ${rowName}`}
                        checked={selected.has(row.id)}
                        onChange={(event) => toggleSelected(row.id, event.target.checked)}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">
                      {formatHumanDate(row.transactionDate)}
                    </TableCell>
                    <TableCell>
                      <MerchantCell
                        displayName={row.displayName}
                        rawText={row.originalDescription}
                        onRename={(name) => renameMerchant(row, name)}
                        ariaLabel={`Merchant for ${rowName}`}
                      />
                    </TableCell>
                    <TableCell>
                      <TransactionAmount amountCents={row.amountCents} />
                    </TableCell>
                    <TableCell>
                      <CategoryPicker
                        value={row.categoryId}
                        transactionType={row.transactionType}
                        categories={categories}
                        onChange={(categoryId) => changeCategory(row, categoryId)}
                        ariaLabel={`Category for ${rowName}`}
                        needsCategory={needsCategory(row.categoryId, row.transactionType)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <TypePicker
                          value={row.transactionType}
                          onChange={(value) => changeType(row, value as ManualTransactionType)}
                          ariaLabel={`Type for ${rowName}`}
                        />
                        {row.counterpartAccountName ? (
                          <p className="text-muted-foreground text-xs">
                            Linked to {row.counterpartAccountName} — changing the type will unlink both.
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </>
      )}
    </div>
  );
}
