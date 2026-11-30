'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireOwner } from '@/server/auth/owner';
import { DuplicateNameError, NotFoundError } from '@/server/db/finance/errors';
import { type BalanceEntry, addBalanceAccount, saveBalances } from '@/server/db/finance/net-worth';
import { BALANCE_ACCOUNT_KINDS, type BalanceAccountKind } from '@/server/finance/net-worth';
import { MoneyError, parseMoney } from '@/server/finance/money';
import { InvalidNameError, assertValidName } from '@/server/finance/taxonomy';
import { type ActionResult, fail, ok } from '../action-result';

/**
 * Net worth's two writes. Each begins with `await requireOwner()` — see
 * CLAUDE.md on why a layout guard does not cover a Server Action.
 */

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entrySchema = z.object({ accountId: z.string().uuid(), balance: z.string().max(32) });

/**
 * Balances typed on the Net worth tab for one date. A blank field is "leave it
 * as it is", not zero — typing only the accounts that changed is the normal
 * case. Amounts are parsed by `money.ts`, the one place money is read.
 */
export async function saveBalancesAction(
  asOfDate: string,
  entries: readonly { readonly accountId: string; readonly balance: string }[],
): Promise<ActionResult> {
  const owner = await requireOwner();

  let parsed: BalanceEntry[];
  try {
    parsed = z
      .array(entrySchema)
      .max(100)
      .parse(entries)
      .filter((entry) => entry.balance.trim() !== '')
      .map((entry) => ({
        accountId: entry.accountId,
        balanceCents: parseMoney(entry.balance.replace(/[$\s]/g, '')),
      }));
  } catch (error) {
    if (error instanceof MoneyError) return fail('Enter amounts like 1,234.56');
    throw error;
  }

  try {
    await saveBalances(owner.userId, dateSchema.parse(asOfDate), parsed);
  } catch (error) {
    if (error instanceof NotFoundError) return fail(error.message);
    throw error;
  }

  revalidatePath('/finance/net-worth');
  return ok();
}

export async function addBalanceAccountAction(name: string, kind: string): Promise<ActionResult> {
  const owner = await requireOwner();

  try {
    const validKind = z
      .enum(Object.keys(BALANCE_ACCOUNT_KINDS) as [BalanceAccountKind, ...BalanceAccountKind[]])
      .parse(kind);
    await addBalanceAccount(owner.userId, assertValidName(name), validKind);
  } catch (error) {
    if (error instanceof InvalidNameError || error instanceof DuplicateNameError)
      return fail(error.message);
    throw error;
  }

  revalidatePath('/finance/net-worth');
  return ok();
}
