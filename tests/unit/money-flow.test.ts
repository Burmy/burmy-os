import { describe, expect, it } from 'vitest';

import { buildMoneyFlow, type MoneyFlow } from '@/server/finance/money-flow';

/** Amounts are invented. */

function total(nodes: MoneyFlow['sources']): number {
  return nodes.reduce((sum, node) => sum + node.amountCents, 0);
}

function shape(flow: MoneyFlow | null): { in: [string, number][]; out: [string, number][] } | null {
  if (flow === null) return null;
  return {
    in: flow.sources.map((node) => [node.label, node.amountCents]),
    out: flow.targets.map((node) => [node.label, node.amountCents]),
  };
}

describe('buildMoneyFlow', () => {
  it('splits income into each category, savings and what is left over', () => {
    const flow = buildMoneyFlow({
      incomeCents: 500_000,
      categories: [
        { categoryId: 'food', name: 'Food', amountCents: 60_000 },
        { categoryId: 'rent', name: 'Mortgage', amountCents: 200_000 },
      ],
      movedToSavingsCents: 100_000,
      maxCategories: 7,
    });
    expect(shape(flow)).toEqual({
      in: [['Income', 500_000]],
      out: [
        ['Mortgage', 200_000],
        ['Food', 60_000],
        ['Moved to savings', 100_000],
        ['Left over', 140_000],
      ],
    });
    expect(flow!.totalCents).toBe(500_000);
  });

  it('shows a month that spent more than it brought in as "From your balance"', () => {
    const flow = buildMoneyFlow({
      incomeCents: 100_000,
      categories: [{ categoryId: 'food', name: 'Food', amountCents: 150_000 }],
      movedToSavingsCents: 0,
      maxCategories: 7,
    });
    expect(shape(flow)).toEqual({
      in: [
        ['Income', 100_000],
        ['From your balance', 50_000],
      ],
      out: [['Food', 150_000]],
    });
  });

  it('treats a category whose refunds beat its charges as money in, never a negative band', () => {
    const flow = buildMoneyFlow({
      incomeCents: 100_000,
      categories: [
        { categoryId: 'food', name: 'Food', amountCents: 40_000 },
        { categoryId: 'shop', name: 'Shopping', amountCents: -5_000 },
      ],
      movedToSavingsCents: 0,
      maxCategories: 7,
    });
    expect(shape(flow)?.in).toEqual([
      ['Income', 100_000],
      ['Refunds', 5_000],
    ]);
    expect(flow!.targets.every((node) => node.amountCents > 0)).toBe(true);
  });

  it('treats money pulled back out of savings as a source', () => {
    const flow = buildMoneyFlow({
      incomeCents: 0,
      categories: [{ categoryId: 'food', name: 'Food', amountCents: 30_000 }],
      movedToSavingsCents: -30_000,
      maxCategories: 7,
    });
    expect(shape(flow)).toEqual({ in: [['From savings', 30_000]], out: [['Food', 30_000]] });
  });

  it('folds categories past the limit into one "Other spending" band', () => {
    const flow = buildMoneyFlow({
      incomeCents: 10_000,
      categories: [
        { categoryId: 'a', name: 'A', amountCents: 4_000 },
        { categoryId: 'b', name: 'B', amountCents: 3_000 },
        { categoryId: 'c', name: 'C', amountCents: 2_000 },
        { categoryId: 'd', name: 'D', amountCents: 1_000 },
      ],
      movedToSavingsCents: 0,
      maxCategories: 2,
    });
    expect(shape(flow)?.out).toEqual([
      ['A', 4_000],
      ['B', 3_000],
      ['Other spending (2)', 3_000],
    ]);
  });

  it('always balances: what goes in equals what comes out', () => {
    const flow = buildMoneyFlow({
      incomeCents: 123_457,
      categories: [
        { categoryId: 'a', name: 'A', amountCents: 99_999 },
        { categoryId: null, name: 'Uncategorized', amountCents: 1_111 },
        { categoryId: 'r', name: 'R', amountCents: -2_222 },
      ],
      movedToSavingsCents: 50_000,
      maxCategories: 1,
    });
    expect(total(flow!.sources)).toBe(total(flow!.targets));
    expect(total(flow!.sources)).toBe(flow!.totalCents);
  });

  it('is null for a month where nothing moved', () => {
    expect(buildMoneyFlow({ incomeCents: 0, categories: [], movedToSavingsCents: 0, maxCategories: 7 })).toBeNull();
  });
});
