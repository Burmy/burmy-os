import { describe, expect, it } from 'vitest';

import {
  addMonths,
  detectRecurring,
  monthlyRecurringTotal,
  type RecurringSourceRow,
  upcomingCharges,
} from '@/server/finance/recurring';

function charges(
  key: string,
  name: string,
  dates: readonly string[],
  amounts: number | readonly number[],
): RecurringSourceRow[] {
  return dates.map((transactionDate, index) => ({
    transactionDate,
    amountCents: typeof amounts === 'number' ? amounts : amounts[index]!,
    merchantKey: key,
    displayName: name,
    categoryName: null,
  }));
}

const MONTHLY = ['2026-06-03', '2026-07-03', '2026-08-03', '2026-09-03', '2026-10-03'];

describe('detectRecurring', () => {
  it('finds a fixed monthly subscription', () => {
    const [found] = detectRecurring(charges('STREAMCO', 'StreamCo', MONTHLY, 1599), '2026-10-20');
    expect(found).toMatchObject({
      cadence: 'monthly',
      amountCents: 1599,
      monthlyCents: 1599,
      chargeCount: 5,
      lastDate: '2026-10-03',
      nextDate: '2026-11-03',
      stopped: false,
      previousAmountCents: null,
    });
  });

  it('flags a price change and keeps it one subscription', () => {
    const [found] = detectRecurring(
      charges('STREAMCO', 'StreamCo', MONTHLY, [999, 999, 999, 999, 1099]),
      '2026-10-20',
    );
    expect(found?.amountCents).toBe(1099);
    expect(found?.previousAmountCents).toBe(999);
  });

  it('a bill that drifts each month is recurring, without a price-changed flag', () => {
    const [found] = detectRecurring(
      charges('CITYUTILITIES', 'City Utilities', MONTHLY, [9981, 10512, 9733, 10101, 9890]),
      '2026-10-20',
    );
    expect(found?.amountVaries).toBe(true);
    expect(found?.previousAmountCents).toBeNull();
  });

  it('separates two subscriptions billed by the same merchant', () => {
    const rows = [
      ...charges('APPSTORE', 'App Store', MONTHLY, 999),
      ...charges(
        'APPSTORE',
        'App Store',
        ['2026-06-15', '2026-07-15', '2026-08-15', '2026-09-15'],
        299,
      ),
    ];
    const found = detectRecurring(rows, '2026-10-20');
    expect(found.map((charge) => charge.amountCents).sort()).toEqual([299, 999]);
  });

  it('finds a yearly charge and spreads it over 12 months', () => {
    const [found] = detectRecurring(
      charges('DOMAINCO', 'DomainCo', ['2025-03-10', '2026-03-10'], 1200),
      '2026-10-20',
    );
    expect(found).toMatchObject({ cadence: 'yearly', nextDate: '2027-03-10', monthlyCents: 100 });
  });

  it('marks a charge that stopped (a paid-off loan) and leaves it out of the monthly total', () => {
    const loan = charges(
      'AUTOLOAN',
      'Auto Loan',
      ['2026-03-15', '2026-04-15', '2026-05-15', '2026-06-15'],
      74697,
    );
    const stream = charges('STREAMCO', 'StreamCo', MONTHLY, 1599);
    const found = detectRecurring([...loan, ...stream], '2026-10-20');

    expect(found.find((charge) => charge.displayName === 'Auto Loan')?.stopped).toBe(true);
    expect(monthlyRecurringTotal(found)).toBe(1599);
  });

  it('marks a recently started subscription as new', () => {
    const [found] = detectRecurring(
      charges('NEWAPP', 'New App', ['2026-08-20', '2026-09-20', '2026-10-20'], 500),
      '2026-10-25',
    );
    expect(found?.isNew).toBe(true);
  });

  it('ignores irregular spending at one merchant', () => {
    const groceries = charges(
      'GROCER',
      'Grocer',
      [
        '2026-07-02',
        '2026-07-09',
        '2026-07-20',
        '2026-08-04',
        '2026-08-28',
        '2026-09-11',
        '2026-10-01',
      ],
      [5512, 2104, 8890, 4302, 6611, 1999, 7120],
    );
    expect(detectRecurring(groceries, '2026-10-20')).toEqual([]);
  });

  it('needs three months before calling something monthly', () => {
    expect(
      detectRecurring(charges('TWICE', 'Twice', ['2026-09-01', '2026-10-01'], 1000), '2026-10-20'),
    ).toEqual([]);
  });
});

describe('upcomingCharges — the bills calendar', () => {
  it('lists active charges due in the next 30 days, soonest first, and skips stopped ones', () => {
    const found = detectRecurring(
      [
        ...charges('STREAMCO', 'StreamCo', MONTHLY, 1599),
        ...charges(
          'RENTCO',
          'RentCo',
          ['2026-07-25', '2026-08-25', '2026-09-25', '2026-10-25'],
          150000,
        ),
        ...charges(
          'AUTOLOAN',
          'Auto Loan',
          ['2026-03-15', '2026-04-15', '2026-05-15', '2026-06-15'],
          74697,
        ),
      ],
      '2026-10-26',
    );

    expect(
      upcomingCharges(found, '2026-10-26').map((entry) => [entry.date, entry.charge.displayName]),
    ).toEqual([
      ['2026-11-03', 'StreamCo'],
      ['2026-11-25', 'RentCo'],
    ]);
  });
});

describe('addMonths', () => {
  it('clamps to the end of a shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
});
