import type { Metadata } from 'next';

import { EmptyState } from '@/components/finance/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Section } from '@/components/ui/section';
import { StatCard } from '@/components/ui/stat-card';
import { StatCardGrid } from '@/components/ui/stat-card-grid';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatHumanDate } from '@/lib/format-date';
import { requireOwner } from '@/server/auth/owner';
import { getRecurringCharges } from '@/server/db/finance/recurring';
import { cents, format, sum } from '@/server/finance/money';
import {
  type RecurringCharge,
  monthlyRecurringTotal,
  upcomingCharges,
} from '@/server/finance/recurring';

export const metadata: Metadata = { title: 'Recurring — Burmy' };

function money(value: number): string {
  return format(cents(value));
}

/**
 * Recurring charges — subscriptions and bills — found in the history, plus the
 * next 30 days of them (owner request, 2026-11-30: "Subscriptions list" and
 * "Bills calendar"). Read-only: it describes charges that already happened and
 * changes nothing. See `server/finance/recurring.ts` for what counts.
 */
export default async function RecurringPage(): Promise<React.ReactElement> {
  const owner = await requireOwner();
  const { charges, asOf } = await getRecurringCharges(owner.userId);

  const active = charges.filter((charge) => !charge.stopped);
  const stopped = charges.filter((charge) => charge.stopped);
  const upcoming = asOf ? upcomingCharges(charges, asOf) : [];
  // Through `money.ts`, like every other money sum (CLAUDE.md invariant 2).
  const upcomingTotal = sum(upcoming.map((entry) => cents(entry.charge.amountCents)));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Recurring"
        {...(asOf
          ? { meta: <span>{`Based on your history through ${formatHumanDate(asOf)}`}</span> }
          : {})}
      />

      {charges.length === 0 ? (
        <EmptyState>
          No recurring charges found yet. A charge needs to repeat for about three months before it
          shows up here.
        </EmptyState>
      ) : (
        <div className="space-y-5">
          <StatCardGrid>
            <StatCard
              label="Recurring per month"
              value={format(monthlyRecurringTotal(charges))}
              hint="Active charges; yearly ones spread over 12"
            />
            <StatCard label="Active" value={String(active.length)} hint="Subscriptions and bills" />
            <StatCard
              label="Next 30 days"
              value={money(upcomingTotal)}
              hint={`${upcoming.length} charges due`}
            />
            <StatCard
              label="Stopped"
              value={String(stopped.length)}
              hint="No charge when one was due"
            />
          </StatCardGrid>

          <Section
            title="Next 30 days"
            description="When each active charge is next due, from its usual rhythm"
          >
            {upcoming.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nothing due in the next 30 days.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Due</TableHead>
                    <TableHead>Charge</TableHead>
                    <TableHead className="text-right">Expected</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {upcoming.map((entry) => (
                    <TableRow key={`${entry.charge.id}-${entry.date}`}>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatHumanDate(entry.date)}
                      </TableCell>
                      <TableCell>{entry.charge.displayName}</TableCell>
                      <TableCell className="tabular text-right">
                        {entry.charge.amountVaries ? '≈ ' : ''}
                        {money(entry.charge.amountCents)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>

          <Section
            title="All recurring charges"
            description="Newest first. Found from repeats in your history"
          >
            <RecurringTable charges={charges} />
          </Section>
        </div>
      )}
    </div>
  );
}

function RecurringTable({
  charges,
}: {
  readonly charges: readonly RecurringCharge[];
}): React.ReactElement {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Charge</TableHead>
          <TableHead>How often</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Last charged</TableHead>
          <TableHead>Next due</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {charges.map((charge) => (
          <TableRow key={charge.id} className={charge.stopped ? 'opacity-60' : undefined}>
            <TableCell>
              <div>{charge.displayName}</div>
              {charge.categoryName ? (
                <div className="text-muted-foreground text-xs">{charge.categoryName}</div>
              ) : null}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {charge.cadence === 'monthly' ? 'Monthly' : 'Yearly'}
            </TableCell>
            <TableCell className="tabular text-right whitespace-nowrap">
              {charge.amountVaries ? '≈ ' : ''}
              {money(charge.amountCents)}
              {charge.previousAmountCents !== null ? (
                <div className="text-muted-foreground text-xs">
                  was {money(charge.previousAmountCents)}
                </div>
              ) : null}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {formatHumanDate(charge.lastDate)}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {charge.stopped ? '—' : formatHumanDate(charge.nextDate)}
            </TableCell>
            <TableCell>
              <div className="flex flex-wrap gap-1">
                {charge.stopped ? <StatusBadge tone="muted">Stopped</StatusBadge> : null}
                {charge.isNew ? <StatusBadge tone="positive">New</StatusBadge> : null}
                {charge.previousAmountCents !== null ? (
                  <StatusBadge tone="attention">Price changed</StatusBadge>
                ) : null}
                {!charge.stopped && !charge.isNew && charge.previousAmountCents === null ? (
                  <StatusBadge tone="neutral">Active</StatusBadge>
                ) : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
