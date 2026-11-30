import { describe, expect, it } from 'vitest';

import {
  type BalanceSnapshot,
  balancesAsOf,
  isDebt,
  monthEnd,
  netWorthByMonth,
  totalBalances,
} from '@/server/finance/net-worth';

const accounts = [
  { id: 'chk', name: 'Checking', type: 'checking' },
  { id: 'card', name: 'Credit Card', type: 'credit_card' },
  { id: 'house', name: 'House', type: 'property' },
  { id: 'mort', name: 'Mortgage', type: 'loan' },
];

function snap(accountId: string, asOfDate: string, balanceCents: number): BalanceSnapshot {
  return { accountId, asOfDate, balanceCents, note: null };
}

describe('net worth', () => {
  it('treats cards and loans as debts, everything else as assets', () => {
    expect(isDebt('credit_card')).toBe(true);
    expect(isDebt('loan')).toBe(true);
    expect(isDebt('checking')).toBe(false);
    expect(isDebt('property')).toBe(false);
    expect(isDebt('brokerage')).toBe(false);
  });

  it('is assets minus debts, from each account’s latest balance on or before the date', () => {
    const snapshots = [
      snap('chk', '2026-09-30', 800000),
      snap('chk', '2026-10-30', 900000),
      snap('card', '2026-10-27', 120000),
      snap('house', '2026-03-01', 40000000),
      snap('mort', '2026-10-01', 30000000),
      snap('chk', '2026-11-29', 1), // after the date asked about — ignored
    ];
    const balances = balancesAsOf(accounts, snapshots, '2026-10-31');
    expect(balances.find((b) => b.account.id === 'chk')?.snapshot?.asOfDate).toBe('2026-10-30');
    expect(totalBalances(balances)).toEqual({
      assetsCents: 40900000,
      debtsCents: 30120000,
      netWorthCents: 10780000,
    });
  });

  it('carries a balance forward and builds one point per month from the first snapshot', () => {
    const months = netWorthByMonth(
      accounts,
      [snap('house', '2026-08-15', 40000000), snap('chk', '2026-10-30', 500000)],
      { year: 2026, month: 10 },
    );
    expect(months.map((m) => [m.month, m.netWorthCents])).toEqual([
      [8, 40000000],
      [9, 40000000],
      [10, 40500000],
    ]);
  });

  it('is empty with no balances', () => {
    expect(netWorthByMonth(accounts, [], { year: 2026, month: 10 })).toEqual([]);
  });

  it('knows month ends', () => {
    expect(monthEnd(2026, 2)).toBe('2026-02-28');
    expect(monthEnd(2028, 2)).toBe('2028-02-29');
    expect(monthEnd(2026, 12)).toBe('2026-12-31');
  });
});
