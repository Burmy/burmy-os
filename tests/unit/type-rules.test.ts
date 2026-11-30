import { describe, expect, it } from 'vitest';

import {
  matchTypeRule,
  rulePrefixFromDescription,
  type TypeRule,
} from '@/server/finance/classify/type-rules';

describe('rulePrefixFromDescription', () => {
  it.each([
    [
      'Online scheduled transfer to SAV 4412 Confirmation# 20448772',
      'Online scheduled transfer to SAV 4412',
    ],
    [
      'Online Banking payment to CRD 9903 Confirmation# 7k2mabx31',
      'Online Banking payment to CRD 9903',
    ],
    ['PAYMENT FROM CHK 2288 CONF#4p9dnrwz6', 'PAYMENT FROM CHK 2288'],
    ['VENMO *JANE DOE 10/29 PMNT SENT Visa Direct', 'VENMO *JANE DOE'],
    ['ACME HOLDINGS DES:PAYROLL ID:123 INDN:DOE', 'ACME HOLDINGS'],
    [
      '  Online   Recurring transfer to CHK 5531   Confirmation# x  ',
      'Online Recurring transfer to CHK 5531',
    ],
  ])('%s → %s', (input, expected) => {
    expect(rulePrefixFromDescription(input)).toBe(expected);
  });

  it('refuses a prefix too short to trust', () => {
    expect(rulePrefixFromDescription('PMT CONF#123')).toBeNull();
    expect(rulePrefixFromDescription('')).toBeNull();
  });
});

describe('matchTypeRule', () => {
  const savings: TypeRule = {
    id: 'r1',
    value: 'Online scheduled transfer to SAV 4412',
    transactionType: 'transfer',
  };
  const card: TypeRule = {
    id: 'r2',
    value: 'Online Banking payment to CRD 9903',
    transactionType: 'credit_card_payment',
  };

  it('matches a later month of the same description, case-insensitively', () => {
    expect(
      matchTypeRule('ONLINE SCHEDULED TRANSFER TO SAV 4412 Confirmation# 99999999', [
        savings,
        card,
      ]),
    ).toBe(savings);
    expect(
      matchTypeRule('Online Banking payment to CRD 9903 Confirmation# abc', [savings, card]),
    ).toBe(card);
  });

  it('does not match a different account', () => {
    expect(
      matchTypeRule('Online scheduled transfer to SAV 7777 Confirmation# 1', [savings, card]),
    ).toBeNull();
    expect(
      matchTypeRule('Online Banking payment to CRD 1111 Confirmation# 1', [savings, card]),
    ).toBeNull();
  });

  it('does not match text that merely contains the prefix', () => {
    expect(matchTypeRule('REFUND Online scheduled transfer to SAV 4412', [savings])).toBeNull();
  });

  it('the longest matching prefix wins', () => {
    const broad: TypeRule = {
      id: 'r3',
      value: 'Online scheduled transfer',
      transactionType: 'credit_card_payment',
    };
    expect(
      matchTypeRule('Online scheduled transfer to SAV 4412 Confirmation# 1', [broad, savings]),
    ).toBe(savings);
  });
});
