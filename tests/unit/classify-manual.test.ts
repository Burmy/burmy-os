import { describe, expect, it } from 'vitest';

import {
  CATEGORYLESS_TRANSACTION_TYPES,
  MANUAL_TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  needsCategory,
  reviewStatusForCorrection,
  takesCategory,
} from '@/server/finance/classify/manual';

describe('takesCategory', () => {
  it('is false for transfer and credit_card_payment — they are in no total', () => {
    for (const type of CATEGORYLESS_TRANSACTION_TYPES) {
      expect(takesCategory(type)).toBe(false);
    }
  });

  it('is true for every other type, investment included — it has a grid column', () => {
    for (const type of ['expense', 'income', 'refund', 'fee', 'adjustment', 'investment']) {
      expect(takesCategory(type)).toBe(true);
    }
  });
});

describe('MANUAL_TRANSACTION_TYPES', () => {
  it('excludes adjustment and fee — neither is a meaningful hand-pick', () => {
    expect(MANUAL_TRANSACTION_TYPES).not.toContain('adjustment');
    expect(MANUAL_TRANSACTION_TYPES).not.toContain('fee');
  });

  it('is exactly the six pickable types, each once', () => {
    expect([...MANUAL_TRANSACTION_TYPES].sort()).toEqual(
      ['credit_card_payment', 'expense', 'income', 'investment', 'refund', 'transfer'].sort(),
    );
  });

  it('every pickable type has a short label — "Card payment" fits the picker', () => {
    for (const type of MANUAL_TRANSACTION_TYPES) {
      expect(TRANSACTION_TYPE_LABELS[type]).toBeTruthy();
    }
    expect(TRANSACTION_TYPE_LABELS.credit_card_payment).toBe('Card payment');
  });

  it('old fee and adjustment rows still have a display label', () => {
    expect(TRANSACTION_TYPE_LABELS.fee).toBe('Fee');
    expect(TRANSACTION_TYPE_LABELS.adjustment).toBe('Adjustment');
  });
});

describe('reviewStatusForCorrection', () => {
  it('is confirmed once a category is set, for any type that takes one', () => {
    expect(reviewStatusForCorrection('cat-1', 'expense')).toBe('confirmed');
    expect(reviewStatusForCorrection('cat-1', 'income')).toBe('confirmed');
    expect(reviewStatusForCorrection('cat-1', 'investment')).toBe('confirmed');
  });

  it('is needs_review with no category — never confirmed-but-uncategorized spending', () => {
    expect(reviewStatusForCorrection(null, 'expense')).toBe('needs_review');
    expect(reviewStatusForCorrection(null, 'refund')).toBe('needs_review');
    expect(reviewStatusForCorrection(null, 'fee')).toBe('needs_review');
  });

  it('an investment with no category NEEDS REVIEW — the grid counts it, so it needs a column', () => {
    // The regression: investment used to be "exclusionary" and resolved without
    // a category, while the grid counted it in Total Expenditure with no
    // column to show it in — Monthly's red "no category" banner, for a row
    // this function had just called resolved.
    expect(reviewStatusForCorrection(null, 'investment')).toBe('needs_review');
  });

  it('is confirmed with NO category for a transfer or card payment — nothing to categorize', () => {
    expect(reviewStatusForCorrection(null, 'transfer')).toBe('confirmed');
    expect(reviewStatusForCorrection(null, 'credit_card_payment')).toBe('confirmed');
  });

  it('is confirmed with NO category when the type is income — the grid sums it by type, not category', () => {
    expect(reviewStatusForCorrection(null, 'income')).toBe('confirmed');
  });
});

describe('needsCategory', () => {
  it('is the UI form of the same rule', () => {
    expect(needsCategory(null, 'expense')).toBe(true);
    expect(needsCategory(null, 'investment')).toBe(true);
    expect(needsCategory('cat-1', 'expense')).toBe(false);
    expect(needsCategory(null, 'income')).toBe(false);
    expect(needsCategory(null, 'credit_card_payment')).toBe(false);
  });
});
