/**
 * The month as one picture (owner request, 2026-11-30): where the money came
 * from on the left, where it went on the right, every band as wide as its
 * dollars. Pure: no React, no database. The Sankey on the Monthly dashboard
 * draws exactly what this returns.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * NOTHING HERE IS A NEW TOTAL. Every input is a figure the dashboard already
 * shows, each already summed by SQL: the month's income, its per-category
 * spending (`getCategoryTotalsForWindow`, which sums to the Expenses card) and
 * money moved to savings (`getMovedToSavings`). This only arranges them so
 * the two sides balance, via `money.ts`.
 *
 * THE TWO SIDES BALANCE BY CONSTRUCTION:
 *
 *   in  = income + refunds + savings drawn down + shortfall
 *   out = each category that cost money + moved to savings + left over
 *
 * - A category whose refunds beat its charges this month (net negative) is
 *   money IN, labelled "Refunds"; it can't be a band of negative width.
 * - Net money pulled back OUT of savings is "From savings", likewise.
 * - Whatever is left is "Left over" when positive, or "From your balance" on
 *   the left when the month spent more than it brought in.
 *
 * Exactly one of "Left over" and "From your balance" can appear, never both.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type Cents, cents, negate, subtract, sum } from '@/server/finance/money';

export interface FlowCategoryInput {
  readonly categoryId: string | null;
  readonly name: string;
  readonly amountCents: number;
}

export type FlowNodeKind =
  | 'income'
  | 'refunds'
  | 'from-savings'
  | 'shortfall'
  | 'category'
  | 'other'
  | 'savings'
  | 'left-over';

export interface FlowNode {
  readonly key: string;
  readonly kind: FlowNodeKind;
  readonly label: string;
  readonly amountCents: Cents;
  /** Set for `kind: 'category'` (`null` = uncategorized). */
  readonly categoryId?: string | null;
}

export interface MoneyFlow {
  readonly sources: readonly FlowNode[];
  readonly targets: readonly FlowNode[];
  /** Both sides' total — identical by construction. */
  readonly totalCents: Cents;
}

export interface MoneyFlowInput {
  /** Already sign-flipped to positive, as on the Income card. */
  readonly incomeCents: number;
  readonly categories: readonly FlowCategoryInput[];
  /** Net transfers to the owner's own accounts; negative = more came back out. */
  readonly movedToSavingsCents: number;
  /** Categories past this many fold into "Other spending". */
  readonly maxCategories: number;
}

/** `null` for a month with nothing in and nothing out — there is no picture to draw. */
export function buildMoneyFlow(input: MoneyFlowInput): MoneyFlow | null {
  const income = cents(Math.max(0, input.incomeCents));
  const moved = cents(input.movedToSavingsCents);

  const spending = input.categories
    .filter((category) => category.amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents);
  const refunds = negate(
    sum(
      input.categories
        .filter((category) => category.amountCents < 0)
        .map((category) => cents(category.amountCents)),
    ),
  );

  const keep = Math.max(0, input.maxCategories);
  const shown = spending.slice(0, keep);
  const folded = spending.slice(keep);

  const targets: FlowNode[] = shown.map((category) => ({
    key: `category:${category.categoryId ?? 'uncategorized'}`,
    kind: 'category',
    label: category.name,
    amountCents: cents(category.amountCents),
    categoryId: category.categoryId,
  }));
  if (folded.length > 0) {
    targets.push({
      key: 'other',
      kind: 'other',
      label: `Other spending (${folded.length})`,
      amountCents: sum(folded.map((category) => cents(category.amountCents))),
    });
  }
  if (moved > 0) {
    targets.push({ key: 'savings', kind: 'savings', label: 'Moved to savings', amountCents: moved });
  }

  const sources: FlowNode[] = [];
  if (income > 0) sources.push({ key: 'income', kind: 'income', label: 'Income', amountCents: income });
  if (refunds > 0) sources.push({ key: 'refunds', kind: 'refunds', label: 'Refunds', amountCents: refunds });
  if (moved < 0) {
    sources.push({
      key: 'from-savings',
      kind: 'from-savings',
      label: 'From savings',
      amountCents: negate(moved),
    });
  }

  const inTotal = sum(sources.map((node) => node.amountCents));
  const outTotal = sum(targets.map((node) => node.amountCents));
  const remainder = subtract(inTotal, outTotal);

  if (remainder > 0) {
    targets.push({ key: 'left-over', kind: 'left-over', label: 'Left over', amountCents: remainder });
  } else if (remainder < 0) {
    sources.push({
      key: 'shortfall',
      kind: 'shortfall',
      label: 'From your balance',
      amountCents: negate(remainder),
    });
  }

  const totalCents = sum(sources.map((node) => node.amountCents));
  if (totalCents === 0) return null;
  return { sources, targets, totalCents };
}
