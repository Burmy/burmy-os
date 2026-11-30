import { randomUUID } from 'node:crypto';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { StageRowInput } from '@/server/db/finance/imports';
import { planStagedDecisions } from '@/server/finance/import/staging';
import { harness, resetDatabase } from './harness';

/**
 * M6's classification layer, against real Postgres: merchant memory and
 * counterpart matching.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why integration tests, not unit tests, for this
 *
 * The pure decision logic (`findQualifyingCounterpart`, `reviewStatusFor`) is
 * already covered in tests/unit/. What can ONLY be proven against a real
 * database is `commitImport()`'s own composition of it: the upsert-on-conflict
 * for merchant memory, the retroactive UPDATE of an ALREADY-COMMITTED
 * counterpart from a prior import (in either import order), and — most
 * importantly — that `type_source = 'default'` genuinely gates every write,
 * so a manually-confirmed transaction (what M7 will eventually produce) is
 * provably never touched by this milestone's automation.
 * ─────────────────────────────────────────────────────────────────────────────
 */

type Accounts = typeof import('@/server/db/finance/accounts');
type Categories = typeof import('@/server/db/finance/categories');
type Imports = typeof import('@/server/db/finance/imports');
type MerchantMemory = typeof import('@/server/db/finance/merchant-memory');
type Transactions = typeof import('@/server/db/finance/transactions');
type TypeRules = typeof import('@/server/db/finance/type-rules');

let accounts: Accounts;
let categories: Categories;
let imports: Imports;
let merchantMemory: MerchantMemory;
let transactions: Transactions;
let typeRules: TypeRules;

beforeAll(async () => {
  await harness();
  [accounts, categories, imports, merchantMemory, transactions, typeRules] = await Promise.all([
    import('@/server/db/finance/accounts'),
    import('@/server/db/finance/categories'),
    import('@/server/db/finance/imports'),
    import('@/server/db/finance/merchant-memory'),
    import('@/server/db/finance/transactions'),
    import('@/server/db/finance/type-rules'),
  ]);
});

beforeEach(async () => {
  await resetDatabase();
});

async function makeOwner(email: string): Promise<string> {
  const { sql } = await harness();
  const id = randomUUID();
  await sql`insert into "user" ("id", "name", "email", "email_verified") values (${id}, ${email}, ${email}, true)`;
  return id;
}

async function makeAccountId(
  ownerId: string,
  type: 'checking' | 'savings' | 'credit_card' | 'brokerage' = 'checking',
  name?: string,
): Promise<string> {
  const account = await accounts.createAccount(ownerId, {
    name: name ?? `Test account ${randomUUID().slice(0, 8)}`,
    type,
    institution: null,
    lastFour: null,
  });
  return account.id;
}

function makeCandidateRow(rowNumber: number, overrides: Partial<StageRowInput> = {}): StageRowInput {
  return {
    rowNumber,
    transactionDate: '2026-05-15',
    postedDate: null,
    description: `ROW ${rowNumber}`,
    amountCents: 1000,
    detectedDirection: 'outflow',
    sourceCategory: null,
    sourceTransactionId: null,
    normalizedMerchant: `MERCHANT ${rowNumber}`,
    merchantKey: `MERCHANT${rowNumber}`,
    dedupeKey: `key-${rowNumber}-${randomUUID()}`,
    dedupeKeyVersion: 1,
    decision: 'exclude',
    duplicateOfTransactionId: null,
    parseError: null,
    suggestedCategoryId: null,
    categorizationSource: null,
    suggestedType: null,
    ...overrides,
  };
}

/** Stages rows exactly as given — no Tier 2 recomputation, since these tests are not about duplicates. */
async function stageRows(
  ownerId: string,
  accountId: string,
  rows: StageRowInput[],
  fileSha256: string = randomUUID().replace(/-/g, ''),
): Promise<string> {
  const decided = rows.map((row) => ({ ...row, decision: 'include' as const }));
  const { importId } = await imports.createStagedImport(ownerId, {
    accountId,
    originalFilename: 'statement.csv',
    fileSha256,
    adapter: 'boa-card',
    rows: decided,
  });
  return importId;
}

/** Uses `planStagedDecisions` for callers that DO care about Tier 2 (the re-upload/idempotency tests). */
async function stageWithReconciliation(
  ownerId: string,
  accountId: string,
  rows: StageRowInput[],
  fileSha256: string = randomUUID().replace(/-/g, ''),
): Promise<string> {
  const keys = rows.map((row) => row.dedupeKey).filter((key): key is string => key !== null);
  const committed = await imports.getCommittedCounts(ownerId, keys);
  const decisions = planStagedDecisions(
    rows.map((row) => ({ rowNumber: row.rowNumber, dedupeKey: row.dedupeKey! })),
    committed,
  );
  const decisionByRow = new Map(decisions.map((decision) => [decision.rowNumber, decision]));
  const decided = rows.map((row) => ({
    ...row,
    decision: decisionByRow.get(row.rowNumber)?.decision ?? 'exclude',
    duplicateOfTransactionId: decisionByRow.get(row.rowNumber)?.duplicateOfTransactionId ?? null,
  }));

  const { importId } = await imports.createStagedImport(ownerId, {
    accountId,
    originalFilename: 'statement.csv',
    fileSha256,
    adapter: 'boa-card',
    rows: decided,
  });
  return importId;
}

async function getTransactionByDedupeKey(dedupeKey: string): Promise<{
  readonly id: string;
  readonly transactionType: string;
  readonly typeSource: string;
  readonly counterpartTransactionId: string | null;
  readonly reviewStatus: string;
  readonly categoryId: string | null;
} | null> {
  const { sql } = await harness();
  const rows = await sql<
    {
      id: string;
      transaction_type: string;
      type_source: string;
      counterpart_transaction_id: string | null;
      review_status: string;
      category_id: string | null;
    }[]
  >`
    select "id", "transaction_type", "type_source", "counterpart_transaction_id", "review_status", "category_id"
    from "finance_transactions" where "dedupe_key" = ${dedupeKey}
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    transactionType: row.transaction_type,
    typeSource: row.type_source,
    counterpartTransactionId: row.counterpart_transaction_id,
    reviewStatus: row.review_status,
    categoryId: row.category_id,
  };
}

async function setTypeSource(dedupeKey: string, typeSource: string): Promise<void> {
  const { sql } = await harness();
  await sql`update "finance_transactions" set "type_source" = ${typeSource} where "dedupe_key" = ${dedupeKey}`;
}

async function setTransactionType(dedupeKey: string, transactionType: string): Promise<void> {
  const { sql } = await harness();
  await sql`update "finance_transactions" set "transaction_type" = ${transactionType} where "dedupe_key" = ${dedupeKey}`;
}

describe('merchant memory', () => {
  it('is empty for a merchant never confirmed before', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const found = await merchantMemory.getMerchantMemoryForKeys(owner, ['NOTSEEN']);
    expect(found.size).toBe(0);
  });

  it('a committed category is remembered, and pre-fills staging for the same merchant next time', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);
    const category = await categories.createCategory(owner, {
      name: 'Gym',
      slug: 'gym',
      kind: 'spending',
    });

    const first = await stageRows(owner, accountId, [
      makeCandidateRow(1, {
        dedupeKey: 'gym-1',
        merchantKey: 'PLANETFITNESS',
        suggestedCategoryId: category.id,
        categorizationSource: 'manual',
      }),
    ]);
    await imports.commitImport(owner, first);

    const remembered = await merchantMemory.getMerchantMemoryForKeys(owner, ['PLANETFITNESS']);
    expect(remembered.get('PLANETFITNESS')).toEqual({ categoryId: category.id, confirmedCount: 1 });

    // A second, later statement carrying the SAME merchant: staging would
    // look this up and pre-fill it — proven directly here.
    const second = await merchantMemory.getMerchantMemoryForKeys(owner, ['PLANETFITNESS']);
    expect(second.get('PLANETFITNESS')?.categoryId).toBe(category.id);
  });

  it('a row committed with the merchant-memory suggestion, untouched, is reviewStatus auto', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);
    const category = await categories.createCategory(owner, {
      name: 'Car Payments',
      slug: 'car-payments',
      kind: 'spending',
    });

    const importId = await stageRows(owner, accountId, [
      makeCandidateRow(1, {
        dedupeKey: 'memory-auto',
        merchantKey: 'CAPITALONEAUTO',
        suggestedCategoryId: category.id,
        categorizationSource: 'merchant_memory',
      }),
    ]);
    await imports.commitImport(owner, importId);

    const txn = await getTransactionByDedupeKey('memory-auto');
    expect(txn?.categoryId).toBe(category.id);
    expect(txn?.reviewStatus).toBe('auto');
  });

  it('confirmedCount increments on repeat confirmation, refreshing the memory', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);
    const category = await categories.createCategory(owner, {
      name: 'Income',
      slug: 'income',
      kind: 'income',
    });

    for (const n of [1, 2, 3]) {
      const importId = await stageRows(owner, accountId, [
        makeCandidateRow(1, {
          dedupeKey: `payroll-${n}`,
          merchantKey: 'NORTHWINDTECHNO',
          amountCents: -200_000,
          suggestedCategoryId: category.id,
          categorizationSource: n === 1 ? 'manual' : 'merchant_memory',
        }),
      ]);
      await imports.commitImport(owner, importId);
    }

    const remembered = await merchantMemory.getMerchantMemoryForKeys(owner, ['NORTHWINDTECHNO']);
    expect(remembered.get('NORTHWINDTECHNO')?.confirmedCount).toBe(3);
  });

  it('an owner override replaces the remembered category going forward', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);
    const gas = await categories.createCategory(owner, { name: 'Gas', slug: 'gas', kind: 'spending' });
    const auto = await categories.createCategory(owner, { name: 'Auto', slug: 'auto', kind: 'spending' });

    const first = await stageRows(owner, accountId, [
      makeCandidateRow(1, {
        dedupeKey: 'override-1',
        merchantKey: 'SHELLSTATION',
        suggestedCategoryId: gas.id,
        categorizationSource: 'manual',
      }),
    ]);
    await imports.commitImport(owner, first);

    // Next month, staging would suggest Gas — the owner instead picks Auto.
    const second = await stageRows(owner, accountId, [
      makeCandidateRow(1, {
        dedupeKey: 'override-2',
        merchantKey: 'SHELLSTATION',
        suggestedCategoryId: auto.id,
        categorizationSource: 'manual',
      }),
    ]);
    await imports.commitImport(owner, second);

    const remembered = await merchantMemory.getMerchantMemoryForKeys(owner, ['SHELLSTATION']);
    expect(remembered.get('SHELLSTATION')?.categoryId).toBe(auto.id);
  });
});

describe('counterpart matching — credit card payments', () => {
  it('links both legs when checking commits FIRST, then the card statement', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'chk-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# 4p9dnrwz6',
        amountCents: 8815,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checkingImport);

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#4p9dnrwz6',
        amountCents: -8815,
        transactionDate: '2026-05-19',
      }),
    ]);
    const result = await imports.commitImport(owner, cardImport);

    expect(result.autoClassifiedCount).toBe(1);

    const checkingTxn = await getTransactionByDedupeKey('chk-leg');
    const cardTxn = await getTransactionByDedupeKey('card-leg');

    expect(checkingTxn?.transactionType).toBe('credit_card_payment');
    expect(checkingTxn?.typeSource).toBe('counterpart_match');
    expect(checkingTxn?.reviewStatus).toBe('auto');
    expect(checkingTxn?.counterpartTransactionId).toBe(cardTxn?.id);

    expect(cardTxn?.transactionType).toBe('credit_card_payment');
    expect(cardTxn?.typeSource).toBe('counterpart_match');
    expect(cardTxn?.counterpartTransactionId).toBe(checkingTxn?.id);
  });

  it('links both legs in the REVERSE order — card statement first, checking second', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'card-leg-r',
        description: 'PAYMENT FROM CHK 2288 CONF#reversed1',
        amountCents: -8815,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'chk-leg-r',
        description: 'Online Banking payment to CRD 9903 Confirmation# reversed1',
        amountCents: 8815,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checkingImport);

    const checkingTxn = await getTransactionByDedupeKey('chk-leg-r');
    const cardTxn = await getTransactionByDedupeKey('card-leg-r');

    expect(checkingTxn?.transactionType).toBe('credit_card_payment');
    expect(cardTxn?.transactionType).toBe('credit_card_payment');
    expect(cardTxn?.typeSource).toBe('counterpart_match');
    expect(cardTxn?.counterpartTransactionId).toBe(checkingTxn?.id);
  });

  it('does not match across owners, even with identical description text', async () => {
    const alice = await makeOwner('alice@burmy.test');
    const bob = await makeOwner('bob@burmy.test');
    const aliceChecking = await makeAccountId(alice, 'checking', 'Alice Checking');
    const bobCard = await makeAccountId(bob, 'credit_card', 'Bob Card');

    const aliceImport = await stageRows(alice, aliceChecking, [
      makeCandidateRow(1, {
        dedupeKey: 'alice-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# crossowner',
        amountCents: 5000,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(alice, aliceImport);

    const bobImport = await stageRows(bob, bobCard, [
      makeCandidateRow(1, {
        dedupeKey: 'bob-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#crossowner',
        amountCents: -5000,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(bob, bobImport);

    const bobTxn = await getTransactionByDedupeKey('bob-leg');
    // Proof of isolation: Bob's row is never linked to Alice's — no cross-owner
    // counterpart match, so `typeSource` stays 'default' and there is no
    // `counterpartTransactionId`. It IS still `credit_card_payment`, but via
    // item 2a's local, single-row pattern fallback (isKnownCardPaymentReceived)
    // — recognizing BoA's own "PAYMENT FROM CHK" shape on a credit-card
    // account never reads another owner's data, so this is not a leak.
    expect(bobTxn?.typeSource).toBe('default');
    expect(bobTxn?.counterpartTransactionId).toBeNull();
    expect(bobTxn?.transactionType).toBe('credit_card_payment');
  });
});

describe('counterpart matching — transfers (non-card)', () => {
  it('labels both legs transfer when neither account is a credit card', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const savingsId = await makeAccountId(owner, 'savings', 'Savings');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'transfer-out',
        description: 'Online Banking transfer to SAV 4412 Confirmation# 4029518337',
        amountCents: 54025,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checkingImport);

    const savingsImport = await stageRows(owner, savingsId, [
      makeCandidateRow(1, {
        dedupeKey: 'transfer-in',
        description: 'Online Banking transfer from CHK 2288 Confirmation# 4029518337',
        amountCents: -54025,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, savingsImport);

    const outTxn = await getTransactionByDedupeKey('transfer-out');
    const inTxn = await getTransactionByDedupeKey('transfer-in');

    expect(outTxn?.transactionType).toBe('transfer');
    expect(inTxn?.transactionType).toBe('transfer');
    expect(inTxn?.typeSource).toBe('counterpart_match');
  });
});

describe('no match stays default — never a guess', () => {
  it('a token with no counterpart anywhere stays the M5 sign-based default', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);

    const importId = await stageRows(owner, accountId, [
      makeCandidateRow(1, {
        dedupeKey: 'unmatched',
        description: 'SUMMIT CREDIT CRD DES:AUTOPAY ID:000000000417338',
        amountCents: 31108,
        transactionDate: '2026-05-27',
      }),
    ]);
    const result = await imports.commitImport(owner, importId);

    expect(result.autoClassifiedCount).toBe(0);
    const txn = await getTransactionByDedupeKey('unmatched');
    expect(txn?.transactionType).toBe('expense');
    expect(txn?.typeSource).toBe('default');
  });

  it('ambiguous — two equally qualifying candidates — classifies neither', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    // Two DIFFERENT committed card-side transactions that both happen to
    // share the same token and the same amount — contrived, but exactly the
    // scenario "exactly one candidate" exists to refuse.
    await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'ambiguous-a',
        description: 'PAYMENT FROM CHK 2288 CONF#ambiguous',
        amountCents: -4000,
        transactionDate: '2026-05-19',
      }),
    ]).then((id) => imports.commitImport(owner, id));

    await stageRows(
      owner,
      cardId,
      [
        makeCandidateRow(1, {
          dedupeKey: 'ambiguous-b',
          description: 'PAYMENT FROM CHK 2288 CONF#ambiguous',
          amountCents: -4000,
          transactionDate: '2026-05-20',
        }),
      ],
      randomUUID().replace(/-/g, ''),
    ).then((id) => imports.commitImport(owner, id));

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'ambiguous-new',
        description: 'Online Banking payment to CRD 9903 Confirmation# ambiguous',
        amountCents: 4000,
        transactionDate: '2026-05-21',
      }),
    ]);
    const result = await imports.commitImport(owner, checkingImport);

    expect(result.autoClassifiedCount).toBe(0);
    const newTxn = await getTransactionByDedupeKey('ambiguous-new');
    expect(newTxn?.typeSource).toBe('default');

    // Neither pre-existing candidate was touched either.
    const a = await getTransactionByDedupeKey('ambiguous-a');
    const b = await getTransactionByDedupeKey('ambiguous-b');
    expect(a?.typeSource).toBe('default');
    expect(b?.typeSource).toBe('default');
  });
});

describe('automatic classification never overwrites a manual decision', () => {
  it('skips a leg the owner typed as something OTHER than a payment, and leaves the new row unmatched too', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'protected-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#protected',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    // What the manual type picker does: the owner decided this is NOT a card
    // payment after all (here: income), and that locks it in. Setting only
    // `type_source` — as this test did before 2026-11-30 — left the row a
    // card payment, which is now legitimately linkable (see the next test).
    await setTypeSource('protected-leg', 'manual_confirmation');
    await setTransactionType('protected-leg', 'income');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'would-have-matched',
        description: 'Online Banking payment to CRD 9903 Confirmation# protected',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    const result = await imports.commitImport(owner, checkingImport);

    expect(result.autoClassifiedCount).toBe(0);

    const protectedLeg = await getTransactionByDedupeKey('protected-leg');
    expect(protectedLeg?.typeSource).toBe('manual_confirmation');
    expect(protectedLeg?.transactionType).toBe('income');
    expect(protectedLeg?.counterpartTransactionId).toBeNull();

    const newLeg = await getTransactionByDedupeKey('would-have-matched');
    expect(newLeg?.typeSource).toBe('default');
    expect(newLeg?.transactionType).toBe('expense');
  });

  it('LINKS a leg the owner typed by hand as a card payment — recording the partner and nothing else', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'hand-typed-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# handtyped',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    // The owner picked "Card payment" on the import screen before committing.
    const [stagedRow] = await imports.getImportRows(owner, checkingImport);
    await imports.updateRowDecision(owner, checkingImport, stagedRow!.id, { typeOverride: 'credit_card_payment' });
    await imports.commitImport(owner, checkingImport);

    const before = await getTransactionByDedupeKey('hand-typed-leg');
    expect(before?.typeSource).toBe('manual_confirmation');
    expect(before?.transactionType).toBe('credit_card_payment');
    expect(before?.counterpartTransactionId).toBeNull();

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#handtyped',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    const cardLeg = await getTransactionByDedupeKey('card-leg');
    const handTyped = await getTransactionByDedupeKey('hand-typed-leg');

    expect(cardLeg?.transactionType).toBe('credit_card_payment');
    expect(cardLeg?.typeSource).toBe('counterpart_match');
    expect(cardLeg?.counterpartTransactionId).toBe(handTyped?.id);

    // Linked both ways, and otherwise exactly as the owner left it.
    expect(handTyped?.counterpartTransactionId).toBe(cardLeg?.id);
    expect(handTyped?.typeSource).toBe('manual_confirmation');
    expect(handTyped?.transactionType).toBe('credit_card_payment');
    expect(handTyped?.reviewStatus).toBe(before?.reviewStatus);
  });

  it('does NOT link a hand-typed leg whose picked type disagrees with the match', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'typed-transfer',
        description: 'Online Banking payment to CRD 9903 Confirmation# mismatch',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    const [stagedRow] = await imports.getImportRows(owner, checkingImport);
    await imports.updateRowDecision(owner, checkingImport, stagedRow!.id, { typeOverride: 'transfer' });
    await imports.commitImport(owner, checkingImport);

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'card-leg-mismatch',
        description: 'PAYMENT FROM CHK 2288 CONF#mismatch',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    const typed = await getTransactionByDedupeKey('typed-transfer');
    expect(typed?.transactionType).toBe('transfer');
    expect(typed?.counterpartTransactionId).toBeNull();

    // The card leg still classifies via the local BoA pattern, unlinked.
    const cardLeg = await getTransactionByDedupeKey('card-leg-mismatch');
    expect(cardLeg?.transactionType).toBe('credit_card_payment');
    expect(cardLeg?.counterpartTransactionId).toBeNull();
  });
});

describe('item 2a — local card-payment fallback when no counterpart exists yet', () => {
  it('classifies a card payment correctly on the FIRST import, with no checking data committed at all', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'first-import-card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#firstimport',
        amountCents: -8815,
        transactionDate: '2026-05-19',
      }),
    ]);
    const result = await imports.commitImport(owner, cardImport);

    // Grid exclusion itself is proven by gridBaseConditions()'s own tests
    // (tests/integration/finance-grid.test.ts) — every row with this
    // transactionType is excluded there regardless of how it got classified.
    // This test proves the classification itself is correct on a first
    // import, with no cross-account data to link to at all.
    const txn = await getTransactionByDedupeKey('first-import-card-leg');
    expect(txn?.transactionType).toBe('credit_card_payment');
    expect(txn?.typeSource).toBe('default');
    expect(txn?.reviewStatus).toBe('auto');
    expect(txn?.counterpartTransactionId).toBeNull();
    expect(result.autoClassifiedCount).toBe(1);
  });

  it('a real counterpart, committed later, still links for real — the fallback never blocks the authoritative match', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'later-link-card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#laterlink',
        amountCents: -8815,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    // Confirm the fallback fired first, exactly as the previous test proves.
    const beforeLink = await getTransactionByDedupeKey('later-link-card-leg');
    expect(beforeLink?.typeSource).toBe('default');

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'later-link-checking-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# laterlink',
        amountCents: 8815,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checkingImport);

    const cardTxn = await getTransactionByDedupeKey('later-link-card-leg');
    const checkingTxn = await getTransactionByDedupeKey('later-link-checking-leg');

    // The retroactive-update code path — completely unmodified by item 2a —
    // correctly upgrades the fallback-classified row to a real link, because
    // it looks identical to any other type_source='default' candidate.
    expect(cardTxn?.transactionType).toBe('credit_card_payment');
    expect(cardTxn?.typeSource).toBe('counterpart_match');
    expect(cardTxn?.counterpartTransactionId).toBe(checkingTxn?.id);
    expect(checkingTxn?.transactionType).toBe('credit_card_payment');
    expect(checkingTxn?.typeSource).toBe('counterpart_match');
    expect(checkingTxn?.counterpartTransactionId).toBe(cardTxn?.id);
  });
});

describe('type override (item 3c) — an owner pre-commit pick is authoritative', () => {
  it('an overridden row is never a candidate for auto-matching, and gets manual_confirmation', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    // The checking leg commits first, exactly as in the ordinary linking test —
    // this row WOULD qualify as a real counterpart for the card leg below.
    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'override-checking-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# overridetest',
        amountCents: 8815,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checkingImport);

    // The card leg's owner manually override it to 'expense' BEFORE commit —
    // simulating the import-review type picker (updateRowDecision's
    // typeOverride path). It carries a token that WOULD otherwise match.
    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'override-card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#overridetest',
        amountCents: -8815,
        transactionDate: '2026-05-19',
      }),
    ]);
    const { sql } = await harness();
    await sql`
      update "finance_import_rows"
      set "suggested_type" = 'expense', "type_overridden" = true
      where "import_id" = ${cardImport}
    `;

    await imports.commitImport(owner, cardImport);

    const cardTxn = await getTransactionByDedupeKey('override-card-leg');
    const checkingTxn = await getTransactionByDedupeKey('override-checking-leg');

    // The override wins outright: not classified as a card payment, not
    // linked, and the checking leg — which would otherwise have been a valid
    // counterpart — is left completely untouched (still 'default', not
    // retroactively linked to a row it can't see was ever excluded).
    expect(cardTxn?.transactionType).toBe('expense');
    expect(cardTxn?.typeSource).toBe('manual_confirmation');
    expect(cardTxn?.counterpartTransactionId).toBeNull();
    expect(checkingTxn?.typeSource).toBe('default');
    expect(checkingTxn?.counterpartTransactionId).toBeNull();
  });
});

describe('re-upload idempotency still holds with classification in the mix', () => {
  it('re-staging the same statement stays a duplicate and commits nothing new', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const accountId = await makeAccountId(owner);
    const rows = [makeCandidateRow(1, { dedupeKey: 'idempotent-key' })];

    const first = await stageWithReconciliation(owner, accountId, rows);
    await imports.commitImport(owner, first);

    const second = await stageWithReconciliation(owner, accountId, rows);
    const result = await imports.commitImport(owner, second);

    expect(result.importedCount).toBe(0);
  });
});

describe('2026-11-30 — a card payment commits without a category; "Automatic" undoes a type pick', () => {
  it('drops a suggested category from a row that commits as a card payment, and does not remember it', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');
    const category = await categories.createCategory(owner, { name: 'Amazon', slug: 'amazon', kind: 'spending' });

    // The BoA "payment received" pattern on a card account: classified as a
    // card payment by the local fallback, while merchant memory had suggested
    // a category for the same merchant key.
    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'payment-with-suggestion',
        description: 'PAYMENT FROM CHK 2288 CONF#nocategory',
        amountCents: -2500,
        merchantKey: 'PAYMENTFROMCHK',
        suggestedCategoryId: category.id,
        categorizationSource: 'merchant_memory',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    const txn = await getTransactionByDedupeKey('payment-with-suggestion');
    expect(txn?.transactionType).toBe('credit_card_payment');
    expect(txn?.categoryId).toBeNull();
    expect((await merchantMemory.getMerchantMemoryForKeys(owner, ['PAYMENTFROMCHK'])).size).toBe(0);
  });

  it('resetRowType takes back a pick and recomputes the preview against CURRENT history', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const cardImport = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'reset-card-leg',
        description: 'PAYMENT FROM CHK 2288 CONF#resettest',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, cardImport);

    const checkingImport = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'reset-checking-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# resettest',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    const [row] = await imports.getImportRows(owner, checkingImport);
    await imports.updateRowDecision(owner, checkingImport, row!.id, { typeOverride: 'expense' });

    const preview = await imports.resetRowType(owner, checkingImport, row!.id);
    expect(preview).toBe('credit_card_payment');

    const [after] = await imports.getImportRows(owner, checkingImport);
    expect(after?.typeOverridden).toBe(false);
    expect(after?.suggestedType).toBe('credit_card_payment');

    // And the reset row links for real at commit, as if never touched.
    await imports.commitImport(owner, checkingImport);
    const checkingTxn = await getTransactionByDedupeKey('reset-checking-leg');
    expect(checkingTxn?.typeSource).toBe('counterpart_match');
    expect(checkingTxn?.counterpartTransactionId).not.toBeNull();
  });
});

describe('remembered type choices (finance_rules), 2026-11-30', () => {
  const firstMonth = 'Online scheduled transfer to SAV 4412 Confirmation# 11111111';
  const nextMonth = 'Online scheduled transfer to SAV 4412 Confirmation# 22222222';

  it('marking a row Transfer by hand remembers it, and the next import is typed by the rule', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const category = await categories.createCategory(owner, { name: 'Savings', slug: 'savings', kind: 'spending' });

    const first = await stageRows(owner, checkingId, [
      makeCandidateRow(1, { dedupeKey: 'sav-1', description: firstMonth, amountCents: 50000 }),
    ]);
    await imports.commitImport(owner, first);
    const firstTxn = await getTransactionByDedupeKey('sav-1');
    expect(firstTxn?.transactionType).toBe('expense');

    await transactions.updateTransactionType(owner, firstTxn!.id, 'transfer');
    const rules = await typeRules.listTypeRules(owner);
    expect(rules.map((rule) => [rule.value, rule.transactionType])).toEqual([
      ['Online scheduled transfer to SAV 4412', 'transfer'],
    ]);

    // Next month, carrying a category merchant memory suggested.
    const second = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'sav-2',
        description: nextMonth,
        amountCents: 50000,
        transactionDate: '2026-06-15',
        suggestedCategoryId: category.id,
        categorizationSource: 'merchant_memory',
      }),
    ]);
    const result = await imports.commitImport(owner, second);

    const txn = await getTransactionByDedupeKey('sav-2');
    expect(txn?.transactionType).toBe('transfer');
    expect(txn?.typeSource).toBe('rule');
    expect(txn?.reviewStatus).toBe('auto');
    expect(txn?.categoryId).toBeNull();
    expect(result.autoClassifiedCount).toBe(1);
  });

  it('a type picked on the import screen is remembered at commit', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');

    const staged = await stageRows(owner, checkingId, [
      makeCandidateRow(1, { dedupeKey: 'picked', description: firstMonth, amountCents: 50000 }),
    ]);
    const [row] = await imports.getImportRows(owner, staged);
    await imports.updateRowDecision(owner, staged, row!.id, { typeOverride: 'transfer' });
    await imports.commitImport(owner, staged);

    expect((await typeRules.listTypeRules(owner)).map((rule) => rule.value)).toEqual([
      'Online scheduled transfer to SAV 4412',
    ]);
  });

  it('correcting a rule-typed row to something else forgets the rule', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');

    const first = await stageRows(owner, checkingId, [
      makeCandidateRow(1, { dedupeKey: 'forget-1', description: firstMonth, amountCents: 50000 }),
    ]);
    await imports.commitImport(owner, first);
    const txn = await getTransactionByDedupeKey('forget-1');
    await transactions.updateTransactionType(owner, txn!.id, 'transfer');
    expect(await typeRules.listTypeRules(owner)).toHaveLength(1);

    await transactions.updateTransactionType(owner, txn!.id, 'expense');
    expect(await typeRules.listTypeRules(owner)).toHaveLength(0);
  });

  it('a rule-typed leg still links when the other half of the payment arrives', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    // Teach the rule from an earlier month.
    const earlier = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'rule-teacher',
        description: 'Online Banking payment to CRD 9903 Confirmation# teach1',
        amountCents: 1000,
        transactionDate: '2026-04-10',
      }),
    ]);
    await imports.commitImport(owner, earlier);
    const teacher = await getTransactionByDedupeKey('rule-teacher');
    await transactions.updateTransactionType(owner, teacher!.id, 'credit_card_payment');

    const checking = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'rule-leg',
        description: 'Online Banking payment to CRD 9903 Confirmation# ruled1',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    await imports.commitImport(owner, checking);
    const ruled = await getTransactionByDedupeKey('rule-leg');
    expect(ruled?.typeSource).toBe('rule');
    expect(ruled?.counterpartTransactionId).toBeNull();

    const card = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'card-half',
        description: 'PAYMENT FROM CHK 2288 CONF#ruled1',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, card);

    const cardTxn = await getTransactionByDedupeKey('card-half');
    const ruledAfter = await getTransactionByDedupeKey('rule-leg');
    expect(cardTxn?.counterpartTransactionId).toBe(ruledAfter?.id);
    expect(ruledAfter?.counterpartTransactionId).toBe(cardTxn?.id);
    expect(ruledAfter?.typeSource).toBe('rule');
  });
});

describe('the import review screen re-checks untouched rows on every load', () => {
  it('a checking payment staged BEFORE its card half was imported shows as a card payment once it is', async () => {
    const owner = await makeOwner('owner@burmy.test');
    const checkingId = await makeAccountId(owner, 'checking', 'Checking');
    const cardId = await makeAccountId(owner, 'credit_card', 'Card');

    const checking = await stageRows(owner, checkingId, [
      makeCandidateRow(1, {
        dedupeKey: 'staged-first',
        description: 'Online Banking payment to CRD 9903 Confirmation# livepreview',
        amountCents: 2500,
        transactionDate: '2026-05-14',
      }),
    ]);
    expect((await imports.getImportRowsWithLivePreview(owner, checking))[0]?.suggestedType).toBeNull();

    const card = await stageRows(owner, cardId, [
      makeCandidateRow(1, {
        dedupeKey: 'committed-second',
        description: 'PAYMENT FROM CHK 2288 CONF#livepreview',
        amountCents: -2500,
        transactionDate: '2026-05-19',
      }),
    ]);
    await imports.commitImport(owner, card);

    const [row] = await imports.getImportRowsWithLivePreview(owner, checking);
    expect(row?.suggestedType).toBe('credit_card_payment');
  });

  it('a name-only memory row does not count as a category suggestion', async () => {
    const owner = await makeOwner('owner@burmy.test');
    await merchantMemory.renameMerchant(owner, 'MERCHANT1', 'My Merchant');
    const found = await merchantMemory.getMerchantMemoryForKeys(owner, ['MERCHANT1']);
    expect(found.get('MERCHANT1')?.categoryId).toBeNull();
  });
});
