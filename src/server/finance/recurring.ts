/**
 * Recurring charges — subscriptions AND bills (owner choice, 2026-11-30: "all
 * recurring, own tab") — found in the transaction history. Pure: no database,
 * no React.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT COUNTS AS RECURRING. Charges from one merchant that repeat on a steady
 * rhythm for a steady amount:
 *
 *   monthly  at least 3 charges in 3 different months, typically 25–35 days
 *            apart, and at most one extra charge beyond one per month
 *   yearly   at least 2 charges, typically 350–380 days apart
 *
 * "Steady amount" is every charge within ±25% of the series' median, so a
 * $9.99 → $10.99 price rise stays one subscription and a utility bill that
 * drifts month to month still counts, while a grocery store visited at random
 * amounts does not.
 *
 * One merchant can carry SEVERAL subscriptions (Apple: $9.99 and $2.99 from the
 * same "APPLE.COM/BILL"). When the merchant as a whole is not steady, each
 * exact amount is tried as its own series.
 *
 * A heuristic, and labelled as one on screen: it only ever DESCRIBES charges
 * that already happened. It never classifies, categorizes or hides anything,
 * so it is outside invariant 5's rules, and a wrong guess costs one line of a
 * list. Money is added up through `money.ts`, like everywhere else.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type Cents, allocateEvenly, cents, sum } from '@/server/finance/money';

export interface RecurringSourceRow {
  readonly transactionDate: string;
  /** Positive = money out, Burmy's convention. Only outflows are passed in. */
  readonly amountCents: number;
  readonly merchantKey: string;
  readonly displayName: string;
  readonly categoryName: string | null;
}

export type Cadence = 'monthly' | 'yearly';

export interface RecurringCharge {
  /** Stable id for a list key: merchant key, plus the amount when one merchant has several. */
  readonly id: string;
  readonly displayName: string;
  readonly categoryName: string | null;
  readonly cadence: Cadence;
  /** The most recent charge's amount. */
  readonly amountCents: number;
  /** The charge before it, when the price changed; else null. */
  readonly previousAmountCents: number | null;
  /** True for a bill whose amount moves around (utilities), where "price changed" means nothing. */
  readonly amountVaries: boolean;
  readonly chargeCount: number;
  readonly firstDate: string;
  readonly lastDate: string;
  /** When the next charge is due, by the cadence. */
  readonly nextDate: string;
  /** Overdue past the grace period — probably cancelled or paid off. */
  readonly stopped: boolean;
  /** First charge within the last ~2.5 months. */
  readonly isNew: boolean;
  /** What it costs per month: the amount, or a yearly amount spread over 12. */
  readonly monthlyCents: number;
}

const MIN_MONTHLY_CHARGES = 3;
const AMOUNT_BAND = 0.25;
const NEW_WITHIN_DAYS = 75;
const GRACE_DAYS: Readonly<Record<Cadence, number>> = { monthly: 15, yearly: 45 };

function toEpochDay(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

function fromEpochDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Same day-of-month `months` later, clamped to the month's last day (Jan 31 → Feb 28). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The cadence a date-sorted series follows, or null when it is not steady enough. */
function seriesCadence(series: readonly RecurringSourceRow[]): Cadence | null {
  if (series.length < 2) return null;

  const amounts = series.map((row) => row.amountCents);
  const mid = median(amounts);
  if (mid <= 0 || amounts.some((amount) => Math.abs(amount - mid) > mid * AMOUNT_BAND)) return null;

  const gaps = series
    .slice(1)
    .map(
      (row, index) => toEpochDay(row.transactionDate) - toEpochDay(series[index]!.transactionDate),
    );
  const gap = median(gaps);
  const months = new Set(series.map((row) => row.transactionDate.slice(0, 7))).size;

  if (
    series.length >= MIN_MONTHLY_CHARGES &&
    months >= MIN_MONTHLY_CHARGES &&
    series.length <= months + 1 &&
    gap >= 25 &&
    gap <= 35
  ) {
    return 'monthly';
  }
  if (gap >= 350 && gap <= 380) return 'yearly';
  return null;
}

function describe(
  id: string,
  series: readonly RecurringSourceRow[],
  cadence: Cadence,
  asOf: string,
): RecurringCharge {
  const last = series[series.length - 1]!;
  const previous = series[series.length - 2] ?? null;
  const recent = series.slice(-4).map((row) => row.amountCents);
  const amountVaries = new Set(recent).size > 2;
  const nextDate = addMonths(last.transactionDate, cadence === 'monthly' ? 1 : 12);
  const asOfDay = toEpochDay(asOf);
  const stopped = asOfDay > toEpochDay(nextDate) + GRACE_DAYS[cadence];

  return {
    id,
    displayName: last.displayName,
    categoryName: last.categoryName,
    cadence,
    amountCents: last.amountCents,
    previousAmountCents:
      !amountVaries && previous !== null && previous.amountCents !== last.amountCents
        ? previous.amountCents
        : null,
    amountVaries,
    chargeCount: series.length,
    firstDate: series[0]!.transactionDate,
    lastDate: last.transactionDate,
    nextDate,
    stopped,
    isNew: !stopped && asOfDay - toEpochDay(series[0]!.transactionDate) <= NEW_WITHIN_DAYS,
    monthlyCents:
      cadence === 'monthly'
        ? last.amountCents
        : (allocateEvenly(cents(last.amountCents), 12)[0] as number),
  };
}

/**
 * Every recurring charge in `rows`, newest charge first. `asOf` is the newest
 * date the ledger reaches — not today — so a statement imported late does not
 * make every subscription look overdue (the same reasoning as
 * `partitionCoverage`'s dormancy rule).
 */
export function detectRecurring(
  rows: readonly RecurringSourceRow[],
  asOf: string,
): RecurringCharge[] {
  const byMerchant = new Map<string, RecurringSourceRow[]>();
  for (const row of rows) {
    if (row.amountCents <= 0 || row.merchantKey === '') continue;
    const group = byMerchant.get(row.merchantKey);
    if (group) group.push(row);
    else byMerchant.set(row.merchantKey, [row]);
  }

  const found: RecurringCharge[] = [];
  for (const [key, group] of byMerchant) {
    const series = [...group].sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));
    const whole = seriesCadence(series);
    if (whole) {
      found.push(describe(key, series, whole, asOf));
      continue;
    }

    // Not steady as a whole — try each exact amount as its own subscription.
    const byAmount = new Map<number, RecurringSourceRow[]>();
    for (const row of series) {
      const sub = byAmount.get(row.amountCents);
      if (sub) sub.push(row);
      else byAmount.set(row.amountCents, [row]);
    }
    for (const [amount, sub] of byAmount) {
      const cadence = seriesCadence(sub);
      if (cadence) found.push(describe(`${key}:${amount}`, sub, cadence, asOf));
    }
  }

  return found.sort(
    (a, b) => b.lastDate.localeCompare(a.lastDate) || a.displayName.localeCompare(b.displayName),
  );
}

/** What the active recurring charges cost per month, together. */
export function monthlyRecurringTotal(charges: readonly RecurringCharge[]): Cents {
  return sum(
    charges.filter((charge) => !charge.stopped).map((charge) => cents(charge.monthlyCents)),
  );
}

export interface UpcomingCharge {
  readonly date: string;
  readonly charge: RecurringCharge;
}

/**
 * The bills calendar: every active charge expected in the `days` after
 * `asOf`, soonest first. A monthly charge whose expected date has already
 * passed without a charge (but is inside the grace period) is listed on its
 * expected date — it is due, not gone.
 */
export function upcomingCharges(
  charges: readonly RecurringCharge[],
  asOf: string,
  days = 30,
): UpcomingCharge[] {
  const end = toEpochDay(asOf) + days;
  const upcoming: UpcomingCharge[] = [];

  for (const charge of charges) {
    if (charge.stopped) continue;
    let date = charge.nextDate;
    while (toEpochDay(date) <= end) {
      if (toEpochDay(date) > toEpochDay(asOf) - GRACE_DAYS[charge.cadence])
        upcoming.push({ date, charge });
      if (charge.cadence === 'yearly') break;
      date = addMonths(date, 1);
    }
  }

  return upcoming.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.charge.displayName.localeCompare(b.charge.displayName),
  );
}

/** For tests and display: the day `days` after `date`. */
export function addDays(date: string, days: number): string {
  return fromEpochDay(toEpochDay(date) + days);
}
