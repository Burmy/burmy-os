import type { Metadata } from 'next';

import { PageHeader } from '@/components/ui/page-header';
import { Section } from '@/components/ui/section';
import { StatCard } from '@/components/ui/stat-card';
import { StatCardGrid } from '@/components/ui/stat-card-grid';
import { BalancesForm } from '@/features/finance/net-worth/balances-form';
import { NetWorthChart } from '@/features/finance/net-worth/net-worth-chart';
import { requireOwner } from '@/server/auth/owner';
import { STATEMENT_BALANCE_NOTE } from '@/server/db/finance/imports';
import { listBalanceSnapshots, listNetWorthAccounts } from '@/server/db/finance/net-worth';
import { MONTH_ABBREVIATIONS } from '@/server/finance/grid';
import { format, subtract } from '@/server/finance/money';
import { balancesAsOf, netWorthByMonth, totalBalances } from '@/server/finance/net-worth';

export const metadata: Metadata = { title: 'Net worth — Burmy' };

/**
 * Net worth over time from stated balances (owner request, 2026-11-30): the
 * bank's closing balance on each imported checking statement, plus balances the
 * owner types for everything else — card, savings, investments, house, car,
 * mortgage. Nothing is fetched from an institution (invariant 3) and nothing is
 * derived from transactions (FINANCE.md, "Balances").
 */
export default async function NetWorthPage(): Promise<React.ReactElement> {
  const owner = await requireOwner();
  const [accounts, snapshots] = await Promise.all([
    listNetWorthAccounts(owner.userId),
    listBalanceSnapshots(owner.userId),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const now = totalBalances(balancesAsOf(accounts, snapshots, today));
  const months = netWorthByMonth(accounts, snapshots, {
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)),
  });
  // The change in the newest month anything was recorded for, not "this
  // calendar month": with no November balances yet, November only carries
  // October forward, and "since last month" would always read $0.00.
  const recordedMonths = new Set(snapshots.map((snapshot) => snapshot.asOfDate.slice(0, 7)));
  let latestIndex = -1;
  months.forEach((m, index) => {
    if (recordedMonths.has(`${m.year}-${String(m.month).padStart(2, '0')}`)) latestIndex = index;
  });
  const latest = latestIndex >= 0 ? months[latestIndex]! : null;
  const previous = latestIndex >= 1 ? months[latestIndex - 1]! : null;
  const change = latest && previous ? subtract(latest.netWorthCents, previous.netWorthCents) : null;
  const hasBalances = snapshots.length > 0;

  const rows = balancesAsOf(accounts, snapshots, today).map(({ account, snapshot }) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    latest: snapshot
      ? {
          asOfDate: snapshot.asOfDate,
          balanceCents: snapshot.balanceCents,
          fromStatement: snapshot.note === STATEMENT_BALANCE_NOTE,
        }
      : null,
  }));

  return (
    <div className="space-y-8">
      <PageHeader title="Net worth" />

      <div className="space-y-5">
        <StatCardGrid>
          <StatCard
            label="Net worth"
            value={hasBalances ? format(now.netWorthCents, { signed: true }) : '—'}
            {...(now.netWorthCents < 0 ? { valueClassName: 'text-destructive' } : {})}
            {...(hasBalances ? {} : { hint: 'Add balances below' })}
          />
          <StatCard
            label={latest ? `Change in ${MONTH_ABBREVIATIONS[latest.month - 1]}` : 'Monthly change'}
            value={change === null ? '—' : format(change, { signed: true })}
            hint={
              change === null || previous === null
                ? 'Needs two months of balances'
                : `Versus the end of ${MONTH_ABBREVIATIONS[previous.month - 1]}`
            }
            {...(change !== null && change < 0 ? { valueClassName: 'text-destructive' } : {})}
          />
          <StatCard
            label="Assets"
            value={format(now.assetsCents)}
            hint="Accounts, investments, property"
          />
          <StatCard label="Debts" value={format(now.debtsCents)} hint="Card balance, loans" />
        </StatCardGrid>

        <Section
          title="Net worth over time"
          description="At the end of each month, from the latest balance of each account"
        >
          <NetWorthChart
            points={months.map((month) => ({
              label: `${MONTH_ABBREVIATIONS[month.month - 1]} ${String(month.year).slice(2)}`,
              netWorthCents: month.netWorthCents,
            }))}
          />
        </Section>

        <Section
          title="Balances"
          description="Type what changed; a blank field keeps the last balance. Checking fills in from each imported statement."
        >
          <BalancesForm rows={rows} today={today} />
        </Section>
      </div>
    </div>
  );
}
