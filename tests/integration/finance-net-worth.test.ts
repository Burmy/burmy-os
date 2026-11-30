import { randomUUID } from 'node:crypto';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { harness, resetDatabase } from './harness';

/**
 * Net worth storage (2026-11-30): a committed statement's closing balance
 * becomes a snapshot, typed balances save and clear, and only the owner's
 * accounts can be written. Accounts and amounts are invented.
 */

type Accounts = typeof import('@/server/db/finance/accounts');
type Imports = typeof import('@/server/db/finance/imports');
type NetWorth = typeof import('@/server/db/finance/net-worth');

let accounts: Accounts;
let imports: Imports;
let netWorth: NetWorth;

beforeAll(async () => {
  await harness();
  [accounts, imports, netWorth] = await Promise.all([
    import('@/server/db/finance/accounts'),
    import('@/server/db/finance/imports'),
    import('@/server/db/finance/net-worth'),
  ]);
});

beforeEach(async () => {
  await resetDatabase();
});

async function makeOwner(email = 'owner@burmy.test'): Promise<string> {
  const { sql } = await harness();
  const id = randomUUID();
  await sql`insert into "user" ("id", "name", "email", "email_verified") values (${id}, ${email}, ${email}, true)`;
  return id;
}

async function stageWithStatementBalance(ownerId: string, accountId: string): Promise<string> {
  const { importId } = await imports.createStagedImport(ownerId, {
    accountId,
    originalFilename: 'statement.csv',
    fileSha256: randomUUID().replace(/-/g, ''),
    adapter: 'boa-deposit',
    rows: [
      {
        rowNumber: 1,
        transactionDate: '2026-10-14',
        postedDate: null,
        description: 'CORNER SHOP',
        amountCents: 1000,
        detectedDirection: 'outflow',
        sourceCategory: null,
        sourceTransactionId: null,
        normalizedMerchant: 'CORNER SHOP',
        merchantKey: 'CORNERSHOP',
        dedupeKey: randomUUID(),
        dedupeKeyVersion: 1,
        decision: 'include',
        duplicateOfTransactionId: null,
        parseError: null,
        suggestedCategoryId: null,
        categorizationSource: null,
        suggestedType: null,
      },
    ],
    statementEnding: { balanceCents: 822857, date: '2026-10-30' },
  });
  return importId;
}

describe('a statement’s closing balance', () => {
  it('becomes the account’s balance snapshot when the import is committed', async () => {
    const owner = await makeOwner();
    const checking = await accounts.createAccount(owner, {
      name: 'Checking',
      type: 'checking',
      institution: null,
      lastFour: null,
    });

    const importId = await stageWithStatementBalance(owner, checking.id);
    expect(await netWorth.listBalanceSnapshots(owner)).toEqual([]);

    await imports.commitImport(owner, importId);
    expect(await netWorth.listBalanceSnapshots(owner)).toEqual([
      {
        accountId: checking.id,
        asOfDate: '2026-10-30',
        balanceCents: 822857,
        note: imports.STATEMENT_BALANCE_NOTE,
      },
    ]);
  });

  it('is never recorded for an import that is discarded', async () => {
    const owner = await makeOwner();
    const checking = await accounts.createAccount(owner, {
      name: 'Checking',
      type: 'checking',
      institution: null,
      lastFour: null,
    });

    const importId = await stageWithStatementBalance(owner, checking.id);
    await imports.discardImport(owner, importId);
    expect(await netWorth.listBalanceSnapshots(owner)).toEqual([]);
  });
});

describe('typed balances', () => {
  it('saves, overwrites the same day, and clears with null', async () => {
    const owner = await makeOwner();
    await netWorth.addBalanceAccount(owner, 'House', 'house');
    await netWorth.addBalanceAccount(owner, 'Mortgage', 'mortgage');
    const list = await netWorth.listNetWorthAccounts(owner);
    const house = list.find((account) => account.name === 'House')!;
    const mortgage = list.find((account) => account.name === 'Mortgage')!;
    expect(house.type).toBe('property');
    expect(mortgage.type).toBe('loan');

    await netWorth.saveBalances(owner, '2026-10-31', [
      { accountId: house.id, balanceCents: 40000000 },
      { accountId: mortgage.id, balanceCents: 30000000 },
    ]);
    await netWorth.saveBalances(owner, '2026-10-31', [
      { accountId: house.id, balanceCents: 41000000 },
    ]);
    await netWorth.saveBalances(owner, '2026-10-31', [
      { accountId: mortgage.id, balanceCents: null },
    ]);

    expect(
      (await netWorth.listBalanceSnapshots(owner)).map((s) => [s.accountId, s.balanceCents]),
    ).toEqual([[house.id, 41000000]]);
  });

  it('refuses an account belonging to someone else, and writes nothing', async () => {
    const alice = await makeOwner('alice@burmy.test');
    const bob = await makeOwner('bob@burmy.test');
    await netWorth.addBalanceAccount(alice, 'Savings', 'savings');
    await netWorth.addBalanceAccount(bob, 'Bob Savings', 'savings');
    const mine = (await netWorth.listNetWorthAccounts(alice))[0]!;
    const theirs = (await netWorth.listNetWorthAccounts(bob))[0]!;

    await expect(
      netWorth.saveBalances(alice, '2026-10-31', [
        { accountId: mine.id, balanceCents: 100 },
        { accountId: theirs.id, balanceCents: 100 },
      ]),
    ).rejects.toThrow();
    expect(await netWorth.listBalanceSnapshots(alice)).toEqual([]);
  });

  it('leaves the old cash "history" account out of net worth', async () => {
    const owner = await makeOwner();
    const { sql } = await harness();
    await sql`insert into "finance_accounts" ("owner_id", "name", "type") values (${owner}, 'Historical', 'cash')`;
    await netWorth.addBalanceAccount(owner, 'Fidelity', 'investments');

    expect(
      (await netWorth.listNetWorthAccounts(owner)).map((account) => [account.name, account.type]),
    ).toEqual([['Fidelity', 'brokerage']]);
  });
});
