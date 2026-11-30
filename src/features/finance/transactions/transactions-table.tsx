'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { FilterBar, FilterField } from '@/components/ui/filter-bar';
import { FilterChip } from '@/components/ui/filter-chip';
import { FilterSelect } from '@/components/ui/filter-select';
import { Input } from '@/components/ui/input';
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
import { EmptyState } from '@/components/finance/empty-state';
import {
  CategoryPicker,
  MerchantCell,
  NoteField,
  TransactionAmount,
  TypePicker,
} from '@/components/finance/transaction-fields';
import { formatHumanDate } from '@/lib/format-date';
import { useNavigate } from '@/lib/use-navigate';
import type { FinanceCategory } from '@/server/db/finance/categories';
import type {
  LedgerFilters,
  LedgerPage,
  LedgerSummary,
  LedgerTransaction,
  MerchantRulePreview,
} from '@/server/db/finance/transactions';
import {
  MANUAL_TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  type ManualTransactionType,
  needsCategory,
  takesCategory,
} from '@/server/finance/classify/manual';
import { displayMerchantName } from '@/server/finance/merchant-display';
import { MerchantRuleDialog } from './merchant-rule-dialog';
import {
  bulkUpdateCategoryAction,
  previewMerchantRuleAction,
  updateTransactionCategoryAction,
  updateTransactionMerchantAction,
  updateTransactionNoteAction,
  updateTransactionTypeAction,
} from './actions';

/**
 * Two chips, not four. "Auto-classified" vs "Confirmed" records WHO filed a
 * row, which never changes what to do about it — the only status worth a
 * filter is the one that needs the owner (owner decision, 2026-11-30). The
 * `auto`/`confirmed` values still exist in the data and still parse from a
 * hand-edited URL; they are just not offered.
 */
const STATUS_CHIPS = [
  ['all', 'All'],
  ['needs_review', 'Needs category'],
] as const;

/** Archived categories stay listed here so a historical row still reads. */
function categoryLabel(category: FinanceCategory): string {
  return category.archivedAt ? `${category.name} (archived)` : category.name;
}

export function TransactionsTable({
  page,
  currentPage,
  totalPages,
  categories,
  years,
  filters,
  summary,
}: {
  readonly page: LedgerPage;
  /** 1-based, already parsed by `parseLedgerFilters` on the server. See the note in the body. */
  readonly currentPage: number;
  /** Computed server-side from `LEDGER_PAGE_SIZE`, which cannot be imported here — see the note in the body. */
  readonly totalPages: number;
  readonly categories: readonly FinanceCategory[];
  readonly years: readonly number[];
  readonly filters: LedgerFilters;
  readonly summary: LedgerSummary;
}): React.ReactElement {
  const router = useRouter();
  // Every filter and page change here pushes a new query string on the SAME
  // route, so no `loading.tsx` boundary is crossed and nothing would otherwise
  // acknowledge the click — see `useNavigate`.
  const { navigate, pending: navigating } = useNavigate();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [rows, setRows] = useState(page.rows);
  const [syncedFrom, setSyncedFrom] = useState(page.rows);
  const [searchDraft, setSearchDraft] = useState(filters.search ?? '');
  /** The pending "apply to this merchant's other transactions?" offer, or null. */
  const [rulePreview, setRulePreview] = useState<{ readonly preview: MerchantRulePreview; readonly categoryId: string } | null>(null);
  const [bulkPending, startTransition] = useTransition();
  /** Ticked rows, for bulk category assignment (moved here from Review, 2026-11-30). */
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState('');

  // A filter change or `router.refresh()` after an edit delivers a NEW
  // `page.rows` reference here. This runs during render, not in a
  // `useEffect` — React's pattern for adjusting state when a prop changes
  // (CLAUDE.md, "react-hooks/set-state-in-effect").
  if (page.rows !== syncedFrom) {
    setSyncedFrom(page.rows);
    setRows(page.rows);
    setSelected(new Set());
  }

  /** Only rows that take a category can be bulk-assigned one. */
  const selectable = rows.filter((row) => takesCategory(row.transactionType));

  function toggleSelected(id: string, checked: boolean): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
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

  function setFilter(key: string, value: string | undefined): void {
    const params = new URLSearchParams(searchParams.toString());
    if (!value || value === 'all') params.delete(key);
    else params.set(key, value);
    params.delete('page'); // any filter change starts back at page 1
    // A day belongs to one month of one year; changing either drops it.
    if (key === 'year' || key === 'month') params.delete('day');
    navigate(params.size > 0 ? `${pathname}?${params.toString()}` : pathname);
  }

  function setPage(nextPage: number): void {
    const params = new URLSearchParams(searchParams.toString());
    if (nextPage <= 1) params.delete('page');
    else params.set('page', String(nextPage));
    navigate(params.size > 0 ? `${pathname}?${params.toString()}` : pathname);
  }

  function submitSearch(): void {
    setFilter('q', searchDraft.trim() || undefined);
  }

  function changeCategory(row: LedgerTransaction, categoryId: string | null): void {
    const previous = row.categoryId;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, categoryId } : r)));

    startTransition(async () => {
      // Always remembered — a hand-picked category teaches future imports.
      const result = await updateTransactionCategoryAction(row.id, categoryId, true);

      // Offered only on a real assignment, never on un-categorizing: "clear
      // this category everywhere" is a destructive bulk action nobody asked
      // for, and the whole point of the rule is to FILL Other, not empty a
      // category.
      if (result.ok && categoryId !== null) {
        const preview = await previewMerchantRuleAction(row.id, categoryId, previous);
        // Silent when there is nothing else from this merchant — a dialog
        // saying "0 other transactions" is an interruption, not information.
        if (preview.ok && preview.preview !== null && preview.preview.willMove.length + preview.preview.conflicting.length > 0) {
          setRulePreview({ preview: preview.preview, categoryId });
        }
      }

      if (!result.ok) {
        toast.error(result.error);
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, categoryId: previous } : r)));
        return;
      }
      toast.success('Updated');
      router.refresh();
    });
  }

  function changeType(row: LedgerTransaction, transactionType: ManualTransactionType): void {
    const previous = { transactionType: row.transactionType, categoryId: row.categoryId };
    // Mirrors the server: becoming a card payment or transfer drops the category.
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

  /**
   * Renames the MERCHANT — every row on screen from it follows at once, and
   * every past and future transaction from it on the next load. Blank goes
   * back to the automatic short name.
   */
  function saveMerchant(row: LedgerTransaction, value: string): void {
    const trimmed = value.trim();
    if (trimmed === row.displayName) return;
    const sameMerchant = (r: LedgerTransaction): boolean => r.normalizedMerchant === row.normalizedMerchant;
    setRows((prev) =>
      prev.map((r) =>
        sameMerchant(r)
          ? { ...r, displayName: trimmed || displayMerchantName(r.normalizedMerchant, r.originalDescription) }
          : r,
      ),
    );

    startTransition(async () => {
      const result = await updateTransactionMerchantAction(row.id, trimmed);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function saveNote(row: LedgerTransaction, value: string): void {
    const trimmed = value.trim();
    if (trimmed === (row.notes ?? '')) return;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, notes: trimmed || null } : r)));

    startTransition(async () => {
      const result = await updateTransactionNoteAction(row.id, trimmed);
      if (!result.ok) toast.error(result.error);
    });
  }

  // The export href is built by the PAGE now, not here — Export became a
  // header action alongside every other page-level action in the app.
  //
  // BOTH PAGINATION NUMBERS COME DOWN AS PROPS, and neither can be computed
  // here. Two separate reasons:
  //
  // `currentPage` used to be `Number(searchParams.get('page') ?? 1)` read
  // straight from the query string. On `?page=abc` that is `NaN`, and NaN
  // survives `Math.floor`, `Math.max` and `Math.min` unchanged — so the footer
  // read "Page NaN of 3", `disabled={NaN <= 1}` was `false` (NaN compares
  // false against everything), and clicking Previous navigated to `?page=NaN`.
  // The server had already parsed the same param correctly via
  // `parseLedgerFilters` and was serving page 1, so the two disagreed about
  // which page was on screen. One parse, on the server, is the fix; a second
  // sanitizer here would just be a second thing to keep in sync.
  //
  // `totalPages` is computed on the server because `LEDGER_PAGE_SIZE` lives in
  // `@/server/db/finance/transactions`, and importing a RUNTIME value from
  // that module into this client component drags the whole DAL — and
  // `postgres` itself — into the browser bundle. The build fails outright
  // (`Can't resolve 'fs'`), which is the good outcome; the bad one would have
  // been shipping it. `import type` from the same module is fine and is what
  // the types above use — only a value import pulls the graph in. This is why
  // the page size was hardcoded as a literal `100` here before, and passing
  // the finished number down is the fix that keeps one source of truth
  // without crossing that boundary.
  //
  // Clamped against the total, which only the count query knows:
  // `parseLedgerFilters` guarantees a page >= 1, but `?page=999` on a
  // three-page ledger is well-formed and would otherwise read "Page 999 of 3"
  // with both buttons disabled and no way back.
  const shownPage = Math.min(currentPage, totalPages);

  return (
    <div className="space-y-8">
      <FilterBar pending={navigating}>
        <FilterSelect
          label="Year"
          value={String(filters.year)}
          onChange={(value) => setFilter('year', value)}
          options={years.map((y) => [String(y), String(y)] as [string, string])}
        />
        <FilterSelect
          label="Month"
          value={filters.month ? String(filters.month) : 'all'}
          onChange={(value) => setFilter('month', value === 'all' ? undefined : value)}
          options={[
            ['all', 'All months'],
            ...Array.from({ length: 12 }, (_, i) => [String(i + 1), MONTH_NAMES[i]!] as [string, string]),
          ]}
        />
        {filters.month !== undefined ? (
          <FilterSelect
            label="Day"
            value={filters.day ? String(filters.day) : 'all'}
            onChange={(value) => setFilter('day', value === 'all' ? undefined : value)}
            options={[
              ['all', 'All days'],
              ...Array.from(
                { length: new Date(Date.UTC(filters.year, filters.month, 0)).getUTCDate() },
                (_, i) => [String(i + 1), String(i + 1)] as [string, string],
              ),
            ]}
          />
        ) : null}
        <FilterSelect
          label="Category"
          value={filters.categoryId ?? 'all'}
          onChange={(value) => setFilter('category', value === 'all' ? undefined : value)}
          options={[
            ['all', 'All categories'],
            ['uncategorized', 'Uncategorized'],
            ...categories.map((c) => [c.id, categoryLabel(c)] as [string, string]),
          ]}
        />
        <FilterSelect
          label="Type"
          value={filters.transactionType ?? 'all'}
          onChange={(value) => setFilter('type', value === 'all' ? undefined : value)}
          options={[
            ['all', 'All types'],
            ...MANUAL_TRANSACTION_TYPES.map((t) => [t, TRANSACTION_TYPE_LABELS[t] ?? t] as [string, string]),
          ]}
        />
        <FilterField label="Search">
          <div className="flex gap-2">
            <Input
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitSearch();
              }}
              placeholder="Merchant or description"
              aria-label="Search merchant or description"
              className="w-56"
            />
            <Button variant="outline" onClick={submitSearch}>
              Search
            </Button>
          </div>
        </FilterField>
      </FilterBar>

      {/* The counts are faceted — computed with every other filter applied
          but NOT the status filter, so selecting one doesn't zero out the
          other. See `statusFacetCounts` in the DAL. */}
      <div className="flex flex-wrap gap-2">
        {STATUS_CHIPS.map(([value, label]) => (
          <FilterChip
            key={value}
            label={label}
            count={summary.statusCounts[value]}
            active={(filters.reviewStatus ?? 'all') === value}
            onClick={() => setFilter('status', value === 'all' ? undefined : value)}
          />
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState>No transactions match this filter.</EmptyState>
      ) : (
        <>
          {selected.size > 0 ? (
            <div className="bg-muted/50 flex flex-wrap items-center gap-2 rounded-md p-3 text-sm">
              <span>{selected.size} selected</span>
              <Select value={bulkCategoryId} onValueChange={setBulkCategoryId}>
                <SelectTrigger aria-label="Category for selected transactions" className="h-8 w-48">
                  <SelectValue placeholder="Choose a category" />
                </SelectTrigger>
                <SelectContent>
                  {categories
                    .filter((category) => category.archivedAt === null)
                    .map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={!bulkCategoryId || bulkPending} onClick={applyBulk}>
                Set category for {selected.size}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          ) : null}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    disabled={selectable.length === 0}
                    checked={selectable.length > 0 && selected.size === selectable.length}
                    onChange={(event) =>
                      setSelected(event.target.checked ? new Set(selectable.map((row) => row.id)) : new Set())
                    }
                  />
                </TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Merchant</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>
                  <span className="sr-only">Note</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const rowName = row.displayName || row.originalDescription;
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      {takesCategory(row.transactionType) ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${rowName}`}
                          checked={selected.has(row.id)}
                          onChange={(event) => toggleSelected(row.id, event.target.checked)}
                        />
                      ) : null}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">
                      {formatHumanDate(row.transactionDate)}
                    </TableCell>
                    <TableCell>
                      <MerchantCell
                        displayName={row.displayName}
                        rawText={row.originalDescription}
                        onRename={(value) => saveMerchant(row, value)}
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
                        // From the row's CURRENT state, not the server's last
                        // status: picking a category clears the warning at once.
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
                          <p className="text-muted-foreground max-w-36 text-xs">
                            Linked to {row.counterpartAccountName} — changing the type unlinks both.
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <NoteField
                        value={row.notes}
                        onSave={(value) => saveNote(row, value)}
                        ariaLabel={`Note for ${rowName}`}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              Page {shownPage} of {totalPages} — {page.totalCount} total
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={shownPage <= 1}
                onClick={() => setPage(shownPage - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={shownPage >= totalPages}
                onClick={() => setPage(shownPage + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Rendered from the ledger rather than from the row, so it survives
          `router.refresh()` re-rendering the table underneath it. */}
      <MerchantRuleDialog
        preview={rulePreview?.preview ?? null}
        categoryId={rulePreview?.categoryId ?? ''}
        categoryName={categories.find((c) => c.id === rulePreview?.categoryId)?.name ?? ''}
        onClose={() => {
          setRulePreview(null);
          router.refresh();
        }}
      />
    </div>
  );
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
