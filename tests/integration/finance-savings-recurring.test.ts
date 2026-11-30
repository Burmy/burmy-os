import { randomUUID } from 'node:crypto';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { harness, resetDatabase } from './harness';

/**
 * The two read-only additions of 2026-11-30, against real Postgres:
 * "Moved to savings" (`getMovedToSavings`) and the Recurring tab
 * (`getRecurringCharges`). Merchants and accounts are invented.
 */

type Accounts = typeof import('@/server/db/finance/accounts');
type Grid = typeof import('@/server/db/finance/grid');
type Recurring = typeof import('@/server/db/finance/recurring');
type MerchantMemory = typeof import('@/server/db/finance/merchant-memory');

let accounts: Accounts;
let grid: Grid;
let recurring: Recurring;
let merchantMemory: MerchantMemory;

beforeAll(async () => {
  await harness();
  [accounts, grid, recurring, merchantMemory] = await Promise.all([
    import('@/server/db/finance/accounts'),
    import('@/server/db/finance/grid'),
    import('@/server/db/finance/recurring'),
    import('@/server/db/finance/merchant-memory'),
  ]);
});

beforeEach(async () => {
  await resetDatabase();
});

async function makeOwner(): Promise<string> {
  const { sql } = await harness();
  const id = randomUUID();
  await sql`insert into "user" ("id", "name", "email", "email_verified") values (${id}, 'o', 'owner@burmy.test', true)`;
  return id;
}

async function makeAccountId(
  ownerId: string,
  type: 'checking' | 'credit_card' = 'checking',
): Promise<string> {
  const account = await accounts.createAccount(ownerId, {
    name: `Account ${randomUUID().slice(0, 8)}`,
    type,
    institution: null,
    lastFour: null,
  });
  return account.id;
}

async function seed(options: {
  readonly ownerId: string;
  readonly accountId: string;
  readonly date: string;
  readonly amountCents: number;
  readonly merchant: string;
  readonly type?: string;
  readonly reviewStatus?: string;
}): Promise<void> {
  const { sql } = await harness();
  await sql`
    insert into "finance_transactions"
      ("owner_id", "account_id", "transaction_date", "original_description", "normalized_merchant",
       "amount_cents", "transaction_type", "type_source", "review_status", "dedupe_key")
    values
      (${options.ownerId}, ${options.accountId}, ${options.date}, ${options.merchant}, ${options.merchant},
       ${options.amountCents}, ${options.type ?? 'expense'}, 'default', ${options.reviewStatus ?? 'confirmed'},
       ${randomUUID()})
  `;
}

describe('getMovedToSavings', () => {
  it('nets transfers per month and for the year, ignoring card payments and other years', async () => {
    const owner = await makeOwner();
    const checking = await makeAccountId(owner);
    const base = { ownerId: owner, accountId: checking, merchant: 'TRANSFER TO SAV 4412' };

    await seed({ ...base, date: '2026-03-02', amountCents: 50000, type: 'transfer' });
    await seed({ ...base, date: '2026-03-20', amountCents: 25000, type: 'transfer' });
    // Money brought back from savings nets against what went out.
    await seed({ ...base, date: '2026-03-25', amountCents: -10000, type: 'transfer' });
    await seed({ ...base, date: '2026-07-01', amountCents: 40000, type: 'transfer' });
    // Not saving: a card payment, and an undecided row.
    await seed({ ...base, date: '2026-03-05', amountCents: 99999, type: 'credit_card_payment' });
    await seed({
      ...base,
      date: '2026-03-06',
      amountCents: 77777,
      type: 'transfer',
      reviewStatus: 'needs_review',
    });
    // Another year.
    await seed({ ...base, date: '2025-12-31', amountCents: 12345, type: 'transfer' });

    const moved = await grid.getMovedToSavings(owner, 2026);
    expect(moved.byMonth.get(3)).toBe(65000);
    expect(moved.byMonth.get(7)).toBe(40000);
    expect(moved.byMonth.has(1)).toBe(false);
    expect(moved.yearCents).toBe(105000);
  });

  it('a transfer between two imported accounts cancels to zero', async () => {
    const owner = await makeOwner();
    const a = await makeAccountId(owner);
    const b = await makeAccountId(owner);
    await seed({
      ownerId: owner,
      accountId: a,
      date: '2026-04-01',
      amountCents: 30000,
      merchant: 'X',
      type: 'transfer',
    });
    await seed({
      ownerId: owner,
      accountId: b,
      date: '2026-04-02',
      amountCents: -30000,
      merchant: 'X',
      type: 'transfer',
    });

    expect((await grid.getMovedToSavings(owner, 2026)).yearCents).toBe(0);
  });
});

describe('getRecurringCharges', () => {
  it('finds a monthly subscription by its display name, and ignores transfers', async () => {
    const owner = await makeOwner();
    const card = await makeAccountId(owner, 'credit_card');
    for (const date of ['2026-06-04', '2026-07-04', '2026-08-04', '2026-09-04', '2026-10-04']) {
      await seed({
        ownerId: owner,
        accountId: card,
        date,
        amountCents: 1599,
        merchant: 'STREAMCO 12345',
      });
      await seed({
        ownerId: owner,
        accountId: card,
        date,
        amountCents: 50000,
        merchant: 'TRANSFER TO SAV 4412',
        type: 'transfer',
      });
    }
    await merchantMemory.renameMerchant(owner, 'STREAMCO12345', 'My Streaming');

    const { charges, asOf } = await recurring.getRecurringCharges(owner);
    expect(asOf).toBe('2026-10-04');
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({
      displayName: 'My Streaming',
      cadence: 'monthly',
      amountCents: 1599,
      nextDate: '2026-11-04',
      stopped: false,
    });
  });

  it('is empty, with no date, for an owner with no transactions', async () => {
    const owner = await makeOwner();
    expect(await recurring.getRecurringCharges(owner)).toEqual({ charges: [], asOf: null });
  });
});
