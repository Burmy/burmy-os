/**
 * Net worth from balance snapshots (owner request, 2026-11-30). Pure: no
 * database, no React.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * BALANCES ARE STATED, NEVER DERIVED (FINANCE.md, "Balances"). Every figure
 * here comes from a `finance_balance_snapshots` row: the bank's own closing
 * balance on an imported checking statement, or a number the owner typed. None
 * is computed from transaction flows — once interest, market movement or a
 * missed import is involved, a derived balance drifts from reality silently.
 *
 * SIGN. A snapshot holds the account's balance as the institution shows it:
 * money you have for an asset, money you OWE for a debt (credit card, loan) —
 * both positive. Net worth = assets − debts. This is NOT the transaction
 * convention (positive = outflow); a balance is a state, not a movement.
 *
 * CARRY-FORWARD. A month's figure uses each account's latest balance on or
 * before that month's last day, so a house valued in March still counts in
 * October. How old each balance is travels with it, so the screen can say
 * "as of March" instead of pretending it is current.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type Cents, cents, subtract, sum } from '@/server/finance/money';

/**
 * What the owner picks when adding an account to net worth, and the account
 * type each becomes. Here, not in the DAL, because the client form needs the
 * labels — a value imported from `server/db/**` into a client component drags
 * the database driver into the browser bundle (CLAUDE.md).
 */
export const BALANCE_ACCOUNT_KINDS = {
  savings: { label: 'Savings', type: 'savings' },
  investments: { label: 'Investments', type: 'brokerage' },
  house: { label: 'House', type: 'property' },
  car: { label: 'Car', type: 'property' },
  mortgage: { label: 'Mortgage', type: 'loan' },
  loan: { label: 'Other loan', type: 'loan' },
} as const;

export type BalanceAccountKind = keyof typeof BALANCE_ACCOUNT_KINDS;

/** Account types that are money owed. Everything else is something you have. */
const DEBT_TYPES = new Set(['credit_card', 'loan']);

export function isDebt(accountType: string): boolean {
  return DEBT_TYPES.has(accountType);
}

export interface NetWorthAccount {
  readonly id: string;
  readonly name: string;
  readonly type: string;
}

export interface BalanceSnapshot {
  readonly accountId: string;
  /** `YYYY-MM-DD`. */
  readonly asOfDate: string;
  readonly balanceCents: number;
  readonly note: string | null;
}

export interface AccountBalance {
  readonly account: NetWorthAccount;
  /** The latest snapshot on or before the date asked about, or null if none yet. */
  readonly snapshot: BalanceSnapshot | null;
}

export interface NetWorthMonth {
  readonly year: number;
  readonly month: number;
  readonly assetsCents: Cents;
  readonly debtsCents: Cents;
  readonly netWorthCents: Cents;
}

function monthEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/** Each account's latest balance on or before `date`. */
export function balancesAsOf(
  accounts: readonly NetWorthAccount[],
  snapshots: readonly BalanceSnapshot[],
  date: string,
): AccountBalance[] {
  return accounts.map((account) => {
    let latest: BalanceSnapshot | null = null;
    for (const snapshot of snapshots) {
      if (snapshot.accountId !== account.id || snapshot.asOfDate > date) continue;
      if (latest === null || snapshot.asOfDate > latest.asOfDate) latest = snapshot;
    }
    return { account, snapshot: latest };
  });
}

/** Assets, debts and net worth from a set of balances. Accounts with no balance yet count as nothing. */
export function totalBalances(
  balances: readonly AccountBalance[],
): Omit<NetWorthMonth, 'year' | 'month'> {
  const assets: Cents[] = [];
  const debts: Cents[] = [];
  for (const { account, snapshot } of balances) {
    if (snapshot === null) continue;
    (isDebt(account.type) ? debts : assets).push(cents(snapshot.balanceCents));
  }
  const assetsCents = sum(assets);
  const debtsCents = sum(debts);
  return { assetsCents, debtsCents, netWorthCents: subtract(assetsCents, debtsCents) };
}

/**
 * Net worth at the end of every month from the first snapshot's month through
 * `through` (inclusive) — empty when there are no snapshots at all.
 */
export function netWorthByMonth(
  accounts: readonly NetWorthAccount[],
  snapshots: readonly BalanceSnapshot[],
  through: { readonly year: number; readonly month: number },
): NetWorthMonth[] {
  const first = snapshots.reduce<string | null>(
    (min, snapshot) => (min === null || snapshot.asOfDate < min ? snapshot.asOfDate : min),
    null,
  );
  if (first === null) return [];

  const months: NetWorthMonth[] = [];
  let year = Number(first.slice(0, 4));
  let month = Number(first.slice(5, 7));
  while (year < through.year || (year === through.year && month <= through.month)) {
    months.push({
      year,
      month,
      ...totalBalances(balancesAsOf(accounts, snapshots, monthEnd(year, month))),
    });
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export { monthEnd };
