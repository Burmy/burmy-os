'use client';

import { ArrowDown, ArrowUp, Archive, Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useOptimistic, useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';

import { CATEGORY_ICONS, CategoryIcon } from '@/components/finance/category-icon';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CategoryKind, FinanceCategory } from '@/server/db/finance/categories';
import {
  CATEGORY_COLOR_KEYS,
  CATEGORY_ICON_KEYS,
  colorVar,
  defaultIconFor,
  resolveCategoryAppearance,
} from '@/server/finance/category-appearance';
import { moveInOrder } from '@/server/finance/taxonomy';
import { cn } from '@/lib/utils';
import type { ActionResult } from './action-result';
import {
  archiveCategoryAction,
  createCategoryAction,
  deleteCategoryAction,
  reorderCategoriesAction,
  restoreCategoryAction,
  updateCategoryAction,
} from './category-actions';

const KIND_LABELS: Record<CategoryKind, string> = {
  spending: 'Spending',
  income: 'Income',
  investment: 'Investment',
};

/**
 * Categories.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * REORDERING IS UP/DOWN BUTTONS, NOT DRAG-AND-DROP.
 *
 * Buttons are keyboard accessible by construction, need no dependency, and this
 * list is reordered a handful of times a year. `dnd-kit` would add ~30KB and a
 * pointer-event surface to solve a problem two buttons already solve — and it
 * would need bespoke keyboard handling to be usable at all.
 *
 * The order is applied optimistically so repeated clicks feel immediate, then the
 * FULL ordered id list is sent to the server, which renumbers densely in one
 * transaction. Sending "move X up" per click would let interleaved requests
 * produce duplicate sort orders.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function CategoriesManager({
  live,
  archived,
  transactionCounts,
}: {
  readonly live: readonly FinanceCategory[];
  readonly archived: readonly FinanceCategory[];
  /** Category id -> committed transaction count. Absent means 0. Delete is only offered at 0 — see `deleteCategoryAction`'s own doc comment for why. */
  readonly transactionCounts: Readonly<Record<string, number>>;
}): React.ReactElement {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FinanceCategory | null>(null);
  const [deleting, setDeleting] = useState<FinanceCategory | null>(null);
  const [pending, startTransition] = useTransition();

  /**
   * `useOptimistic` rather than `useState` seeded from props.
   *
   * The server is the source of truth — it renumbers and revalidates — so local
   * order is only a preview held for the duration of the request. `useOptimistic`
   * reverts to the server value automatically when the transition settles, which
   * means a rejected reorder needs no manual rollback and a successful one needs
   * no reconciliation. Mirroring props into `useState` would need a
   * setState-during-render to stay in sync, and would silently keep a stale order
   * if the write failed.
   */
  const [order, previewOrder] = useOptimistic<
    readonly FinanceCategory[],
    readonly FinanceCategory[]
  >(live, (_current, next) => next);

  function move(index: number, delta: -1 | 1): void {
    // Bounds are checked HERE, not by comparing the result: `moveInOrder` always
    // returns a fresh array, so an identity check against it would never fire.
    const target = index + delta;
    if (target < 0 || target >= order.length) return;

    const next = moveInOrder(order, index, delta);

    startTransition(async () => {
      previewOrder(next);
      const result = await reorderCategoriesAction(next.map((c) => c.id));
      if (!result.ok) toast.error(result.error);
    });
  }

  function run(action: () => Promise<ActionResult>, success: string): void {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(result.error);
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Categories</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            The row axis of the monthly grid. Merchant-shaped names are fine.
          </p>
        </div>

        <Dialog open={creating} onOpenChange={setCreating}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="size-4" />
              Add category
            </Button>
          </DialogTrigger>
          <CategoryDialog
            key={creating ? 'create-open' : 'create-closed'}
            title="Add category"
            category={null}
            onDone={() => setCreating(false)}
          />
        </Dialog>
      </div>

      {order.length === 0 ? (
        <p className="text-muted-foreground mt-8 text-sm">No categories yet.</p>
      ) : (
        <ul className="mt-6 divide-y border-t border-b">
          {order.map((category, index) => (
            <li key={category.id} className="flex items-center gap-3 py-2">
              <div className="flex flex-col">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6"
                  aria-label={`Move ${category.name} up`}
                  disabled={index === 0 || pending}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6"
                  aria-label={`Move ${category.name} down`}
                  disabled={index === order.length - 1 || pending}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown className="size-3.5" />
                </Button>
              </div>

              <CategoryIcon appearance={resolveCategoryAppearance(category)} />
              <span className="flex-1 text-sm font-medium">{category.name}</span>

              <span className="text-muted-foreground text-xs">{KIND_LABELS[category.kind]}</span>

              <Dialog
                open={editing?.id === category.id}
                onOpenChange={(open) => setEditing(open ? category : null)}
              >
                <DialogTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${category.name}`}>
                    <Pencil className="size-4" />
                  </Button>
                </DialogTrigger>
                <CategoryDialog
                  key={`${category.id}-${editing?.id === category.id ? 'open' : 'closed'}`}
                  title={`Edit ${category.name}`}
                  category={category}
                  onDone={() => setEditing(null)}
                />
              </Dialog>

              <Button
                variant="ghost"
                size="icon"
                aria-label={`Archive ${category.name}`}
                disabled={pending}
                onClick={() =>
                  run(() => archiveCategoryAction(category.id), `${category.name} archived`)
                }
              >
                <Archive className="size-4" />
              </Button>

              <DeleteCategoryButton
                category={category}
                count={transactionCounts[category.id] ?? 0}
                pending={pending}
                onRequestDelete={setDeleting}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">
            Archived
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Kept so past transactions stay attributable. Their names are free to reuse.
          </p>
          <ul className="mt-3 divide-y border-t border-b">
            {archived.map((category) => (
              <li key={category.id} className="flex items-center gap-3 py-2">
                <CategoryIcon appearance={resolveCategoryAppearance(category)} className="opacity-60" />
                <span className="text-muted-foreground flex-1 text-sm">{category.name}</span>
                <span className="text-muted-foreground text-xs">{KIND_LABELS[category.kind]}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => restoreCategoryAction(category.id), `${category.name} restored`)
                  }
                >
                  <RotateCcw className="size-4" />
                  Restore
                </Button>

                <DeleteCategoryButton
                  category={category}
                  count={transactionCounts[category.id] ?? 0}
                  pending={pending}
                  onRequestDelete={setDeleting}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete "${deleting?.name}"?`}
        description="This category has no transactions, so nothing else is affected. This can't be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (!deleting) return;
          run(() => deleteCategoryAction(deleting.id), `${deleting.name} deleted`);
        }}
      />
    </div>
  );
}

function DeleteCategoryButton({
  category,
  count,
  pending,
  onRequestDelete,
}: {
  readonly category: FinanceCategory;
  readonly count: number;
  readonly pending: boolean;
  readonly onRequestDelete: (category: FinanceCategory) => void;
}): React.ReactElement {
  const canDelete = count === 0;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Delete ${category.name}`}
      disabled={pending || !canDelete}
      {...(canDelete ? {} : { title: `${count} transaction${count === 1 ? '' : 's'} — archive instead` })}
      onClick={() => onRequestDelete(category)}
    >
      <Trash2 className="size-4" />
    </Button>
  );
}

function CategoryDialog({
  title,
  category,
  onDone,
}: {
  readonly title: string;
  readonly category: FinanceCategory | null;
  readonly onDone: () => void;
}): React.ReactElement {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? 'spending');
  // Tracked so the "Automatic" choice can preview what automatic means.
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? '');
  const [color, setColor] = useState(category?.color ?? '');
  // What "Automatic" resolves to right now: the name's icon, the position's color.
  const automatic = resolveCategoryAppearance({
    name: name || 'Category',
    sortOrder: category?.sortOrder ?? 0,
  });
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData): void {
    // Radix Select does not post a native form value.
    formData.set('kind', kind);

    startTransition(async () => {
      const outcome = category
        ? await updateCategoryAction(category.id, formData)
        : await createCategoryAction(formData);

      setResult(outcome);
      if (outcome.ok) {
        toast.success(category ? 'Category updated' : 'Category added');
        onDone();
      }
    });
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          `kind` decides which grid section the row appears in, and whether it counts toward
          Expenses.
        </DialogDescription>
      </DialogHeader>

      <form action={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
          />
          {result && !result.ok ? (
            <p role="alert" className="text-destructive text-sm">
              {result.error}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="kind-trigger">Kind</Label>
          <Select value={kind} onValueChange={(value) => setKind(value as CategoryKind)}>
            <SelectTrigger id="kind-trigger">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(KIND_LABELS) as CategoryKind[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {KIND_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-xs">
            Investments appear in the grid and in Total Outflow, but not in Expenses.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Color</legend>
          <div className="flex flex-wrap gap-1.5">
            <Swatch
              name="color"
              value=""
              checked={color === ''}
              onSelect={setColor}
              fill={automatic.color}
              label="Automatic"
              automatic
            />
            {CATEGORY_COLOR_KEYS.map((key, index) => (
              <Swatch
                key={key}
                name="color"
                value={key}
                checked={color === key}
                onSelect={setColor}
                fill={colorVar(key)}
                label={`Color ${index + 1}`}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Icon</legend>
          <div className="grid grid-cols-10 gap-1">
            <IconChoice
              value=""
              checked={icon === ''}
              onSelect={setIcon}
              iconKey={defaultIconFor(name)}
              label={`Automatic (${defaultIconFor(name)})`}
              automatic
            />
            {CATEGORY_ICON_KEYS.map((key) => (
              <IconChoice
                key={key}
                value={key}
                checked={icon === key}
                onSelect={setIcon}
                iconKey={key}
                label={key.replace(/-/g, ' ')}
              />
            ))}
          </div>
          <p className="text-muted-foreground text-xs">
            Automatic picks from the name and the category&apos;s place in the list.
          </p>
        </fieldset>

        <DialogFooter>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

/**
 * One color choice: a native radio (so the form posts it with no extra
 * wiring) drawn as a round swatch. "Automatic" carries a small A.
 */
function Swatch({
  name,
  value,
  checked,
  onSelect,
  fill,
  label,
  automatic = false,
}: {
  readonly name: string;
  readonly value: string;
  readonly checked: boolean;
  readonly onSelect: (value: string) => void;
  readonly fill: string;
  readonly label: string;
  readonly automatic?: boolean;
}): React.ReactElement {
  return (
    <label
      title={label}
      className={cn(
        'relative flex size-7 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-background',
        'has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2',
        checked && 'ring-foreground ring-2',
      )}
      style={{ backgroundColor: fill }}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onSelect(value)}
        className="sr-only"
        aria-label={label}
      />
      {checked ? (
        <Check className="size-3.5 text-white" aria-hidden="true" />
      ) : automatic ? (
        <span className="text-[10px] font-semibold text-white" aria-hidden="true">
          A
        </span>
      ) : null}
    </label>
  );
}

function IconChoice({
  value,
  checked,
  onSelect,
  iconKey,
  label,
  automatic = false,
}: {
  readonly value: string;
  readonly checked: boolean;
  readonly onSelect: (value: string) => void;
  readonly iconKey: keyof typeof CATEGORY_ICONS;
  readonly label: string;
  readonly automatic?: boolean;
}): React.ReactElement {
  const Icon = CATEGORY_ICONS[iconKey];
  return (
    <label
      title={label}
      className={cn(
        'relative flex size-8 cursor-pointer items-center justify-center rounded-md border border-transparent',
        'hover:bg-muted has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2',
        checked && 'border-foreground bg-muted',
      )}
    >
      <input
        type="radio"
        name="icon"
        value={value}
        checked={checked}
        onChange={() => onSelect(value)}
        className="sr-only"
        aria-label={label}
      />
      <Icon className="size-4" aria-hidden="true" />
      {automatic ? (
        <span
          className="bg-foreground text-background absolute -top-1 -right-1 rounded-sm px-0.5 text-[9px] leading-tight font-semibold"
          aria-hidden="true"
        >
          A
        </span>
      ) : null}
    </label>
  );
}
