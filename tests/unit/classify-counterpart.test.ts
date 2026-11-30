import { describe, expect, it } from 'vitest';

import {
  type CounterpartCandidate,
  dateWindow,
  extractConfirmationToken,
  findQualifyingCounterpart,
  isKnownCardPaymentReceived,
} from '@/server/finance/classify/counterpart';

describe('extractConfirmationToken', () => {
  it('extracts from the checking-side "Confirmation#" form, with a space', () => {
    expect(extractConfirmationToken('Online Banking payment to CRD 9903 Confirmation# 4p9dnrwz6')).toBe(
      '4p9dnrwz6',
    );
  });

  it('extracts from the card-side "CONF#" form, with no space', () => {
    expect(extractConfirmationToken('PAYMENT FROM CHK 2288 CONF#4p9dnrwz6')).toBe('4p9dnrwz6');
  });

  it('is case-insensitive on the prefix and lowercases the token, so both forms compare equal', () => {
    expect(extractConfirmationToken('conf#AbC123')).toBe('abc123');
    expect(extractConfirmationToken('CONFIRMATION# AbC123')).toBe('abc123');
  });

  it('returns null when there is no confirmation marker at all', () => {
    expect(extractConfirmationToken('SUMMIT CREDIT CRD DES:AUTOPAY ID:000000000417338')).toBeNull();
    expect(extractConfirmationToken('')).toBeNull();
  });
});

describe('dateWindow', () => {
  it('computes a symmetric ±N day window', () => {
    expect(dateWindow('2026-05-15', 7)).toEqual({ start: '2026-05-08', end: '2026-05-22' });
  });

  it('crosses a month boundary correctly', () => {
    expect(dateWindow('2026-05-03', 7)).toEqual({ start: '2026-04-26', end: '2026-05-10' });
  });

  it('crosses a year boundary correctly', () => {
    expect(dateWindow('2026-01-02', 7)).toEqual({ start: '2025-12-26', end: '2026-01-09' });
  });
});

describe('findQualifyingCounterpart', () => {
  const checkingLeg: CounterpartCandidate = {
    id: 'card-txn',
    amountCents: -8815,
    description: 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6',
    accountType: 'credit_card',
  };

  it('matches on token + exact negated amount, labelling credit_card_payment when either side is a card', () => {
    const match = findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [checkingLeg]);
    expect(match).toEqual({ id: 'card-txn', transactionType: 'credit_card_payment' });
  });

  it('resolves credit_card_payment even when THIS side (not the candidate) is the card account', () => {
    // Importing the card statement second: the candidate is the checking leg,
    // not a credit_card account, but the label must still be card payment.
    const checkingCandidate: CounterpartCandidate = {
      id: 'checking-txn',
      amountCents: 8815,
      description: 'Online Banking payment to CRD 9903 Confirmation# 4p9dnrwz6',
      accountType: 'checking',
    };
    const match = findQualifyingCounterpart('4p9dnrwz6', -8815, 'credit_card', [checkingCandidate]);
    expect(match).toEqual({ id: 'checking-txn', transactionType: 'credit_card_payment' });
  });

  it('labels transfer when neither side is a credit_card account', () => {
    const savingsCandidate: CounterpartCandidate = {
      id: 'savings-txn',
      amountCents: -54025,
      description: 'Online Banking transfer from CHK 2288 Confirmation# 4029518337',
      accountType: 'savings',
    };
    const match = findQualifyingCounterpart('4029518337', 54025, 'checking', [savingsCandidate]);
    expect(match).toEqual({ id: 'savings-txn', transactionType: 'transfer' });
  });

  it('returns null with zero candidates — the safe default, never a guess', () => {
    expect(findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [])).toBeNull();
  });

  it('returns null when the candidate amount is not the EXACT negation (same sign, or different magnitude)', () => {
    const sameSign: CounterpartCandidate = { ...checkingLeg, amountCents: 8815 };
    const wrongMagnitude: CounterpartCandidate = { ...checkingLeg, amountCents: -8816 };
    expect(findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [sameSign])).toBeNull();
    expect(findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [wrongMagnitude])).toBeNull();
  });

  it('returns null when the candidate token does not EXACTLY match — protects against an ILIKE substring false positive', () => {
    // The SQL pre-filter is a substring ILIKE; this candidate's real token
    // merely CONTAINS the search token as a substring and must be rejected.
    const substringCollision: CounterpartCandidate = {
      ...checkingLeg,
      description: 'PAYMENT FROM CHK 2288 CONF#94p9dnrwz6x',
    };
    expect(findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [substringCollision])).toBeNull();
  });

  it('returns null when more than one candidate qualifies — ambiguous, so no classification at all', () => {
    const duplicate: CounterpartCandidate = { ...checkingLeg, id: 'card-txn-2' };
    expect(findQualifyingCounterpart('4p9dnrwz6', 8815, 'checking', [checkingLeg, duplicate])).toBeNull();
  });
});

describe('isKnownCardPaymentReceived', () => {
  it('recognizes the real, observed BoA card-payment shape on a credit-card account, inflow', () => {
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', -8815)).toBe(
      true,
    );
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 2288 CONF#7k2mabx31', -54025)).toBe(
      true,
    );
  });

  it('is case-insensitive on the whole pattern, like extractConfirmationToken', () => {
    expect(isKnownCardPaymentReceived('credit_card', 'payment from chk 2288 conf#4p9dnrwz6', -8815)).toBe(
      true,
    );
  });

  it('tolerates surrounding whitespace', () => {
    expect(isKnownCardPaymentReceived('credit_card', '  PAYMENT FROM CHK 2288 CONF#4p9dnrwz6  ', -8815)).toBe(
      true,
    );
  });

  it('refuses a non-credit-card account, even with the exact description', () => {
    expect(isKnownCardPaymentReceived('checking', 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', -8815)).toBe(false);
    expect(isKnownCardPaymentReceived('savings', 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', -8815)).toBe(false);
  });

  it('refuses an outflow — a real payment received always reduces what is owed', () => {
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', 8815)).toBe(
      false,
    );
  });

  it('refuses a merchant name that merely contains "PAYMENT" — the anchor is exact, not a substring test', () => {
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT SOLUTIONS INC SPRINGFIELD TX', -1000)).toBe(
      false,
    );
    expect(
      isKnownCardPaymentReceived('credit_card', 'ONLINE PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', -8815),
    ).toBe(false); // extra leading text breaks the ^ anchor
    expect(
      isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6 EXTRA', -8815),
    ).toBe(false); // extra trailing text breaks the $ anchor
  });

  it('refuses a near-miss format — last-four must be exactly 4 digits, token must be alphanumeric', () => {
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 228 CONF#4p9dnrwz6', -8815)).toBe(
      false,
    );
    expect(isKnownCardPaymentReceived('credit_card', 'PAYMENT FROM CHK 2288 CONF#', -8815)).toBe(false);
  });
});

describe('findQualifyingCounterpart — legs typed by hand', () => {
  // Typed by hand as a card payment at import. Until 2026-11-30 such a leg
  // could never be linked, which left 25 of the owner's real payments unpaired.
  const handTypedChecking: CounterpartCandidate = {
    id: 'checking-txn',
    amountCents: 4250,
    description: 'Online Banking payment to CRD 9903 Confirmation# handtyped1',
    accountType: 'checking',
    lockedType: 'credit_card_payment',
  };

  it('links a hand-typed candidate when the match agrees with the type picked', () => {
    expect(findQualifyingCounterpart('handtyped1', -4250, 'credit_card', [handTypedChecking])).toEqual({
      id: 'checking-txn',
      transactionType: 'credit_card_payment',
    });
  });

  it('refuses a hand-typed candidate whose picked type disagrees — the owner decided', () => {
    const typedAsTransfer: CounterpartCandidate = { ...handTypedChecking, lockedType: 'transfer' };
    expect(findQualifyingCounterpart('handtyped1', -4250, 'credit_card', [typedAsTransfer])).toBeNull();
  });

  it('applies the same rule to THIS row when it was typed by hand', () => {
    const untouched: CounterpartCandidate = { ...handTypedChecking, lockedType: null };
    expect(
      findQualifyingCounterpart('handtyped1', -4250, 'credit_card', [untouched], 'credit_card_payment'),
    ).toEqual({ id: 'checking-txn', transactionType: 'credit_card_payment' });
    expect(findQualifyingCounterpart('handtyped1', -4250, 'credit_card', [untouched], 'transfer')).toBeNull();
  });
});
