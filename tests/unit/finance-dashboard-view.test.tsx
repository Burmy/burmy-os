import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  FinanceDashboard,
  type FinanceDashboardProps,
} from '@/features/finance/dashboard/finance-dashboard';
import { buildSpendingCalendar, buildYearCalendar } from '@/server/finance/spending-calendar';

/**
 * WHY THIS FILE EXISTS.
 *
 * The statement-coverage work shipped with 1,267 passing unit tests, a clean
 * typecheck and a clean lint, and was still broken on the owner's real data in
 * two visible ways:
 *
 *   1. A retired account held the coverage line eight months in the past, so
 *      every month rendered `MonthNotReady` instead of stat cards.
 *   2. With no covered month in the selected year, the Year Overview printed a
 *      row of $0.00 cards and two empty charts — directly above a Full year grid
 *      showing real numbers.
 *
 * Both were pure-function results being rendered; neither pure function was
 * wrong on its own inputs, and there was no test that RENDERED this component at
 * all. `finance-dashboard.test.ts` tests the arithmetic, which is the part that
 * was already correct.
 *
 * So these are deliberately not more arithmetic tests. Each one asserts what is
 * on the screen in a state the owner actually hit, and the two marked
 * "REGRESSION" fail against the code as shipped.
 *
 * `useRouter` is mocked for `MonthNavigator`'s `useNavigate`, the same way every
 * other component test in this suite does it.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Recharts measures its container, which jsdom reports as 0x0 — charts render
// nothing and their surrounding Sections still mount. Nothing here asserts on
// chart internals; the assertions are about which BLOCKS are on screen.

const summary = {
  year: 2026,
  month: 7,
  incomeCents: 640_000,
  expenseCents: 512_345,
  netCents: 127_655,
  transactionCount: 96,
  expenseTransactionCount: 71,
  // 512,345 ÷ 71, rounded to the cent.
  avgTransactionCents: 7_216,
};

function props(overrides: Partial<FinanceDashboardProps> = {}): FinanceDashboardProps {
  return {
    year: 2026,
    month: 7,
    years: [2026, 2025],
    coverage: {
      covered: true,
      monthEnd: '2026-07-31',
      accounts: [
        { name: 'BoA Checking', latestDate: '2026-08-07' },
        { name: 'BoA Credit Card', latestDate: '2026-08-26' },
      ],
      dormant: [],
    },
    previousMonthLabel: 'Jun',
    actions: null,
    summary,
    comparison: null,
    baseline: null,
    avgDailySpendingCents: 16_527,
    spendingDays: { days: 18, of: 31 },
    trend: [],
    categoryBreakdown: [],
    appearances: {},
    moneyFlow: null,
    spendingCalendar: buildSpendingCalendar(2026, 7, []),
    topExpenses: [],
    ytd: {
      summary: {
        year: 2026,
        monthsElapsed: 7,
        incomeCents: 4_480_000,
        expenseCents: 3_586_415,
        netCents: 893_585,
        averageMonthlyExpenseCents: 512_345,
        savingsRatePercent: 19.9,
        highestSpendingMonth: null,
      },
      expenseTransactionCount: 512,
      trend: [],
      annualCategories: [],
      moneyFlow: null,
      calendar: buildYearCalendar(
        [
          { month: 1, expenseCents: 400_000 },
          { month: 7, expenseCents: 512_345 },
        ],
        7,
      ).months,
      records: { highestIncome: null, highestSpending: null, lowestSpending: null, bestNet: null },
    },
    ...overrides,
  };
}

/** The This Year tab is behind a toggle, and every year-view assertion needs it. */
async function openYearView(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'This Year' }));
}

describe('FinanceDashboard — month view', () => {
  it('shows the headline numbers for a covered month', () => {
    render(<FinanceDashboard {...props()} />);

    expect(screen.getByText('$6,400.00')).toBeInTheDocument();
    expect(screen.getByText('$5,123.45')).toBeInTheDocument();
    expect(screen.queryByText(/isn.t fully imported yet/i)).not.toBeInTheDocument();
  });

  it('renders income as a POSITIVE figure', () => {
    // `summary.incomeCents` is already sign-flipped at the DB boundary. The
    // Income card once ran it through `formatInflow` as well and printed
    // -$6,400.00 for a real paycheck — a bug that reached the running app
    // because nothing rendered this card.
    render(<FinanceDashboard {...props()} />);

    expect(screen.getByText('$6,400.00')).toBeInTheDocument();
    expect(screen.queryByText('-$6,400.00')).not.toBeInTheDocument();
  });

  it('shows the numbers AND a coverage note when the month is not covered (2026-10-19)', () => {
    // Until 2026-10-19 the cards were replaced by an explanation; the owner
    // wanted the figures regardless, so the explanation became one line above
    // them naming each account still short of the month's end.
    render(
      <FinanceDashboard
        {...props({
          coverage: {
            covered: false,
            monthEnd: '2026-08-31',
            accounts: [
              { name: 'BoA Checking', latestDate: '2026-08-07' },
              { name: 'BoA Credit Card', latestDate: '2026-08-26' },
            ],
            dormant: [],
          },
        })}
      />,
    );

    const note = screen.getByRole('status');
    expect(note).toHaveTextContent(/isn.t fully imported yet/i);
    expect(note).toHaveTextContent('BoA Checking through Aug 7, 2026');
    expect(note).toHaveTextContent('BoA Credit Card through Aug 26, 2026');
    // The stat cards stay: the numbers cover what has arrived.
    expect(screen.getByText('$5,123.45')).toBeInTheDocument();
    expect(screen.getByText('$6,400.00')).toBeInTheDocument();
    expect(screen.getByText('Largest expenses this month')).toBeInTheDocument();
  });

  it('lists only the accounts still to come, not a written-off one, and only those short of the month end', () => {
    // The retired "Historical (2024-2025)" account is not waited on, so the
    // note does not name it; an account already past the month's end is not
    // "still to come" either.
    render(
      <FinanceDashboard
        {...props({
          coverage: {
            covered: false,
            monthEnd: '2026-08-31',
            accounts: [
              { name: 'BoA Checking', latestDate: '2026-08-07' },
              { name: 'BoA Credit Card', latestDate: '2026-09-02' },
            ],
            dormant: [{ name: 'Historical (2024-2025)', latestDate: '2025-12-01' }],
          },
        })}
      />,
    );

    const note = screen.getByRole('status');
    expect(note).toHaveTextContent('BoA Checking through Aug 7, 2026');
    expect(note).not.toHaveTextContent('BoA Credit Card');
    expect(note).not.toHaveTextContent('Historical');
  });

  it('keeps the trend charts up even for an uncovered month', () => {
    // History is never gated; since 2026-10-19 it is not trimmed either.
    render(
      <FinanceDashboard
        {...props({
          coverage: { covered: false, monthEnd: '2026-08-31', accounts: [], dormant: [] },
        })}
      />,
    );

    expect(screen.getByText('Income vs Expenses')).toBeInTheDocument();
    expect(screen.getByText('Where the money went')).toBeInTheDocument();
    expect(screen.getByText('Spending calendar')).toBeInTheDocument();
  });

  it('draws the calendar with one link per day, each to that day’s transactions', () => {
    render(<FinanceDashboard {...props()} />);
    // `props()` is July 2026: 31 days.
    const day = screen.getByRole('link', { name: 'Jul 14: nothing spent' });
    expect(day).toHaveAttribute('href', '/finance/transactions?year=2026&month=7&day=14');
    expect(screen.getByRole('navigation', { name: 'Spending per day, Jul 2026' })).toBeInTheDocument();
  });

  it('lists each category with its amount, linking to its transactions for the month', () => {
    render(
      <FinanceDashboard
        {...props({
          categoryBreakdown: [
            { categoryId: 'c-food', name: 'Food', amountCents: 64_012, txnCount: 9, percentOfExpenses: 100 },
          ],
        })}
      />,
    );
    const row = screen.getByRole('link', { name: /Food/ });
    expect(row).toHaveTextContent('$640.12');
    expect(row).toHaveAttribute('href', '/finance/transactions?year=2026&month=7&category=c-food');
  });
});

describe('FinanceDashboard — year view', () => {
  it('shows YTD figures when the year has covered months', async () => {
    render(<FinanceDashboard {...props()} />);
    await openYearView();

    expect(screen.getByText('YTD Income')).toBeInTheDocument();
    expect(screen.getByText('$44,800.00')).toBeInTheDocument();
    expect(screen.queryByText(/no fully imported months/i)).not.toBeInTheDocument();
  });

  it('labels a completed year without the "YTD" prefix', async () => {
    render(
      <FinanceDashboard
        {...props({
          ytd: { ...props().ytd, summary: { ...props().ytd.summary, monthsElapsed: 12 } },
        })}
      />,
    );
    await openYearView();

    expect(screen.getByText('Income')).toBeInTheDocument();
    expect(screen.queryByText('YTD Income')).not.toBeInTheDocument();
  });

  it('says nothing is imported instead of printing $0.00 across the board', async () => {
    // REGRESSION — the zeroed Year Overview. `monthsElapsed: 0` is an honest
    // result (no month of this year is covered), but rendering it as a row of
    // real-looking $0.00 cards above a grid full of real numbers is not an
    // honest way to show it.
    render(
      <FinanceDashboard
        {...props({
          ytd: {
            ...props().ytd,
            summary: {
              year: 2026,
              monthsElapsed: 0,
              incomeCents: 0,
              expenseCents: 0,
              netCents: 0,
              averageMonthlyExpenseCents: 0,
              savingsRatePercent: null,
              highestSpendingMonth: null,
            },
          },
        })}
      />,
    );
    await openYearView();

    expect(screen.getByText('Nothing imported for 2026 yet')).toBeInTheDocument();
    expect(screen.queryByText('YTD Income')).not.toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    // The account dates explain WHY, here as much as in the month view.
    expect(screen.getByText('BoA Checking')).toBeInTheDocument();
  });
});

describe('FinanceDashboard — round 4 layout (2026-11-30)', () => {
  it('shows Average transaction where Moved to savings was, and no Insights', () => {
    render(<FinanceDashboard {...props()} />);
    expect(screen.getByText('Avg. transaction')).toBeInTheDocument();
    expect(screen.getByText('$72.16')).toBeInTheDocument();
    expect(screen.queryByText('Moved to savings')).not.toBeInTheDocument();
    expect(screen.queryByText('Insights')).not.toBeInTheDocument();
    expect(screen.queryByText('Largest income')).not.toBeInTheDocument();
  });

  it('compares the average transaction with last month and the 12-month average', () => {
    const metric = { deltaCents: 1_000, deltaPercent: 16.1, direction: 'unfavorable' as const };
    const comparison = { income: metric, expense: metric, net: metric, avgTransaction: metric };
    render(<FinanceDashboard {...props({ comparison, baseline: comparison })} />);
    // Four metrics × (vs Jun + vs 12-mo avg).
    expect(screen.getAllByText(/vs Jun/)).toHaveLength(4);
    expect(screen.getAllByText(/vs 12-mo avg/)).toHaveLength(4);
  });

  it('drops YTD moved to savings from the year view', async () => {
    render(<FinanceDashboard {...props()} />);
    await openYearView();
    expect(screen.queryByText('YTD moved to savings')).not.toBeInTheDocument();
    expect(screen.getByText('Avg. transaction')).toBeInTheDocument();
  });

  it('shows the year as month tiles, each opening that month, future months inert', async () => {
    render(<FinanceDashboard {...props()} />);
    await openYearView();
    const july = screen.getByRole('link', { name: 'Jul 2026: $5,123.45' });
    expect(july).toHaveAttribute('href', '/finance/monthly?year=2026&month=7');
    // August is past the newest import: drawn, but not a link.
    expect(screen.queryByRole('link', { name: /^Aug 2026/ })).not.toBeInTheDocument();
  });

  it("lists the selected year's record months", async () => {
    render(
      <FinanceDashboard
        {...props({
          ytd: {
            ...props().ytd,
            records: {
              highestIncome: { ...summary, month: 3, incomeCents: 900_000 },
              highestSpending: null,
              lowestSpending: null,
              bestNet: null,
            },
          },
        })}
      />,
    );
    await openYearView();
    expect(screen.getByText('Records this year')).toBeInTheDocument();
    expect(screen.getByText('Highest-income month')).toBeInTheDocument();
    expect(screen.getByText('$9,000.00')).toBeInTheDocument();
    expect(screen.getByText('Mar 2026')).toBeInTheDocument();
  });
});

describe('FinanceDashboard — the full rows of cards (2026-10-19)', () => {
  it('shows eight month cards, Expense transactions and Days with spending included', () => {
    render(<FinanceDashboard {...props()} />);
    expect(screen.getByText('Expense transactions')).toBeInTheDocument();
    expect(screen.getByText('71')).toBeInTheDocument();
    expect(screen.getByText('Days with spending')).toBeInTheDocument();
    expect(screen.getByText('18 of 31')).toBeInTheDocument();
  });

  it('shows eight year cards, Avg. daily spending, Expense transactions and Months imported included', async () => {
    render(
      <FinanceDashboard
        {...props({
          ytd: {
            ...props().ytd,
            summary: {
              ...props().ytd.summary,
              highestSpendingMonth: { month: 3, incomeCents: 640_000, expenseCents: 812_345 },
            },
          },
        })}
      />,
    );
    await openYearView();
    // 3,586,415 cents over Jan–Jul 2026 = 212 days → $169.17 a day.
    expect(screen.getByText('Avg. daily spending')).toBeInTheDocument();
    expect(screen.getByText('$169.17')).toBeInTheDocument();
    expect(screen.getByText('over 212 days')).toBeInTheDocument();
    expect(screen.getByText('Expense transactions')).toBeInTheDocument();
    expect(screen.getByText('512')).toBeInTheDocument();
    expect(screen.getByText('7 of 12')).toBeInTheDocument();
  });
});
