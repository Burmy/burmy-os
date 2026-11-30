import { describe, expect, it } from 'vitest';

import type { FinanceImportRowView } from '@/server/db/finance/imports';
import { effectiveType, rowBucket, rowReason } from '@/features/finance/import/row-status';

/** A fully "ready" row by default — every test overrides only what it's testing. */
function makeRow(overrides: Partial<FinanceImportRowView> = {}): FinanceImportRowView {
  return {
    id: 'row-1',
    rowNumber: 1,
    transactionDate: '2026-05-15',
    postedDate: null,
    description: 'MERCHANT 1',
    normalizedMerchant: 'MERCHANT 1',
    amountCents: 1000,
    sourceCategory: null,
    decision: 'include',
    decisionOverridden: false,
    duplicateOfTransactionId: null,
    categoryId: 'category-1',
    categorizationSource: 'merchant_memory',
    suggestedType: null,
    typeOverridden: false,
    reviewNote: null,
    parseError: null,
    displayName: 'Merchant 1',
    ...overrides,
  };
}

describe('rowBucket', () => {
  it('a parse failure is "skipped" — it can never be imported, whatever else it carries', () => {
    expect(rowBucket(makeRow({ parseError: 'could not parse amount', amountCents: null }))).toBe('skipped');
    expect(
      rowBucket(makeRow({ parseError: 'bad row', decision: 'exclude', categoryId: 'category-1' })),
    ).toBe('skipped');
  });

  it('a system-defaulted exclude (dedupe, untouched) is "duplicate"', () => {
    expect(rowBucket(makeRow({ decision: 'exclude', decisionOverridden: false }))).toBe('duplicate');
  });

  it('an OWNER-unticked row is "skipped", never "attention" for lacking a category', () => {
    const row = makeRow({ decision: 'exclude', decisionOverridden: true, categoryId: null });
    expect(rowBucket(row)).toBe('skipped');
  });

  it('a card payment or transfer is "notCounted" — imported, unlike a skipped row', () => {
    expect(rowBucket(makeRow({ suggestedType: 'credit_card_payment' }))).toBe('notCounted');
    expect(rowBucket(makeRow({ suggestedType: 'transfer', categoryId: null }))).toBe('notCounted');
  });

  it('a hand-picked card payment is "notCounted" too', () => {
    expect(rowBucket(makeRow({ suggestedType: 'credit_card_payment', typeOverridden: true }))).toBe('notCounted');
  });

  it('an uncategorized expense is "attention"', () => {
    expect(rowBucket(makeRow({ categoryId: null }))).toBe('attention');
  });

  it('an uncategorized INCOME row is "ready" — it commits resolved, so the screen must not say otherwise', () => {
    // The regression: inflows with no category sat under "Needs attention",
    // then committed as auto-classified with nothing to review.
    expect(rowBucket(makeRow({ amountCents: -5500, categoryId: null }))).toBe('ready');
  });

  it('an inflow hand-typed as a refund needs a category again', () => {
    expect(
      rowBucket(makeRow({ amountCents: -5500, categoryId: null, suggestedType: 'refund', typeOverridden: true })),
    ).toBe('attention');
  });

  it('a categorized, included row is "ready"', () => {
    expect(rowBucket(makeRow())).toBe('ready');
  });

  it('an unticked card-payment row is "skipped" — the decision is checked first', () => {
    const row = makeRow({ decision: 'exclude', decisionOverridden: true, suggestedType: 'credit_card_payment' });
    expect(rowBucket(row)).toBe('skipped');
  });
});

describe('effectiveType', () => {
  it('is the pick, else the preview, else expense/income by sign', () => {
    expect(effectiveType(makeRow({ suggestedType: 'income', typeOverridden: true }))).toBe('income');
    expect(effectiveType(makeRow({ suggestedType: 'transfer' }))).toBe('transfer');
    expect(effectiveType(makeRow({ amountCents: 1000 }))).toBe('expense');
    expect(effectiveType(makeRow({ amountCents: -1000 }))).toBe('income');
    expect(effectiveType(makeRow({ amountCents: null }))).toBeNull();
  });
});

describe('rowReason', () => {
  it('a parse failure reports the actual error message', () => {
    expect(rowReason(makeRow({ parseError: 'amount column missing' }), 'skipped')).toBe(
      "Can't read this row — amount column missing",
    );
  });

  it('Ready is truthful about WHY', () => {
    expect(rowReason(makeRow({ categorizationSource: 'manual' }), 'ready')).toBe('Ready — category selected');
    expect(rowReason(makeRow({ categorizationSource: 'merchant_memory' }), 'ready')).toBe(
      'Ready — auto-categorized',
    );
    expect(rowReason(makeRow({ amountCents: -100, categoryId: null }), 'ready')).toBe('Ready — income');
  });

  it('attention asks for a category', () => {
    expect(rowReason(makeRow({ categoryId: null }), 'attention')).toBe('Needs a category');
  });

  it('notCounted names card payment vs transfer', () => {
    expect(rowReason(makeRow({ suggestedType: 'credit_card_payment' }), 'notCounted')).toBe(
      'Not counted — card payment',
    );
    expect(rowReason(makeRow({ suggestedType: 'transfer' }), 'notCounted')).toBe('Not counted — transfer');
  });

  it('duplicate and skipped', () => {
    expect(rowReason(makeRow({ decision: 'exclude' }), 'duplicate')).toBe('Duplicate — already imported');
    expect(rowReason(makeRow({ decision: 'exclude', decisionOverridden: true }), 'skipped')).toBe('Not importing');
  });
});
