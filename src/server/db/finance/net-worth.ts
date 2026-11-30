/**
 * Owner-scoped storage for net worth: the accounts that count, and their
 * balance snapshots. The arithmetic is pure (`server/finance/net-worth.ts`).
 *
 * `finance_balance_snapshots` existed since M1 and was empty until 2026-11-30.
 * Rows come from two places only: a committed checking statement's stated
 * closing balance (`commitImport`), and the owner typing a balance here.
 */

import { and, asc, eq, inArray, ne } from 'drizzle-orm';

import { getDb } from '@/server/db';
import { financeAccounts, financeBalanceSnapshots } from '@/server/db/schema';
import {
  BALANCE_ACCOUNT_KINDS,
  type BalanceAccountKind,
  type BalanceSnapshot,
  type NetWorthAccount,
} from '@/server/finance/net-worth';
import { createAccount } from './accounts';
import { NotFoundError } from './errors';

/**
 * Every active account except `cash` — the "Historical (2024–2025)" bucket the
 * spreadsheet import created is a ledger of old transactions, not a place money
 * is held.
 */
export async function listNetWorthAccounts(ownerId: string): Promise<NetWorthAccount[]> {
  return getDb()
    .select({ id: financeAccounts.id, name: financeAccounts.name, type: financeAccounts.type })
    .from(financeAccounts)
    .where(
      and(
        eq(financeAccounts.ownerId, ownerId),
        eq(financeAccounts.isActive, true),
        ne(financeAccounts.type, 'cash'),
      ),
    )
    .orderBy(asc(financeAccounts.sortOrder), asc(financeAccounts.name));
}

export async function listBalanceSnapshots(ownerId: string): Promise<BalanceSnapshot[]> {
  return getDb()
    .select({
      accountId: financeBalanceSnapshots.accountId,
      asOfDate: financeBalanceSnapshots.asOfDate,
      balanceCents: financeBalanceSnapshots.balanceCents,
      note: financeBalanceSnapshots.note,
    })
    .from(financeBalanceSnapshots)
    .where(eq(financeBalanceSnapshots.ownerId, ownerId))
    .orderBy(asc(financeBalanceSnapshots.asOfDate));
}

export interface BalanceEntry {
  readonly accountId: string;
  /** The balance as the institution shows it (owed, for a debt). `null` removes that day's balance. */
  readonly balanceCents: number | null;
}

/**
 * Save balances typed for one date. Every account id must be the owner's — a
 * foreign or unknown id refuses the whole save, so a stale form can never
 * write half of what it showed.
 */
export async function saveBalances(
  ownerId: string,
  asOfDate: string,
  entries: readonly BalanceEntry[],
): Promise<void> {
  if (entries.length === 0) return;

  await getDb().transaction(async (tx) => {
    const ids = [...new Set(entries.map((entry) => entry.accountId))];
    const owned = await tx
      .select({ id: financeAccounts.id })
      .from(financeAccounts)
      .where(and(eq(financeAccounts.ownerId, ownerId), inArray(financeAccounts.id, ids)));
    if (owned.length !== ids.length) throw new NotFoundError('Account');

    for (const entry of entries) {
      if (entry.balanceCents === null) {
        await tx
          .delete(financeBalanceSnapshots)
          .where(
            and(
              eq(financeBalanceSnapshots.ownerId, ownerId),
              eq(financeBalanceSnapshots.accountId, entry.accountId),
              eq(financeBalanceSnapshots.asOfDate, asOfDate),
            ),
          );
        continue;
      }

      await tx
        .insert(financeBalanceSnapshots)
        .values({
          ownerId,
          accountId: entry.accountId,
          asOfDate,
          balanceCents: entry.balanceCents,
          note: null,
        })
        .onConflictDoUpdate({
          target: [financeBalanceSnapshots.accountId, financeBalanceSnapshots.asOfDate],
          set: { balanceCents: entry.balanceCents, note: null },
        });
    }
  });
}

/** A balance-only account: one Burmy never imports statements into, only tracks a balance for. */
export async function addBalanceAccount(
  ownerId: string,
  name: string,
  kind: BalanceAccountKind,
): Promise<void> {
  await createAccount(ownerId, {
    name,
    type: BALANCE_ACCOUNT_KINDS[kind].type,
    institution: null,
    lastFour: null,
  });
}
