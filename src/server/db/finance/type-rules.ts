/**
 * Storage for remembered type choices — see `classify/type-rules.ts` for what a
 * rule is and why it satisfies invariant 5.
 *
 * Rules live in `finance_rules`, a table that existed since M1 and stayed empty
 * until 2026-11-30. Only one shape is written here: `field = 'description'`,
 * `operator = 'starts_with'`, `transaction_type` = transfer or card payment,
 * no category. Anything else in the table is ignored, so a future rule kind
 * cannot be misread as one of these.
 *
 * Writes take the caller's open transaction: both callers (`commitImport`,
 * `updateTransactionType`) already hold one, and the rule must commit or roll
 * back with the type change that taught it.
 */

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { type Db, getDb } from '@/server/db';
import { financeRules } from '@/server/db/schema';
import {
  RULE_TRANSACTION_TYPES,
  type TypeRule,
  isRuleTransactionType,
  matchTypeRule,
  rulePrefixFromDescription,
} from '@/server/finance/classify/type-rules';

type DbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0];

function typeRuleConditions(ownerId: string) {
  return and(
    eq(financeRules.ownerId, ownerId),
    eq(financeRules.field, 'description'),
    eq(financeRules.operator, 'starts_with'),
    eq(financeRules.enabled, true),
    isNull(financeRules.categoryId),
    inArray(financeRules.transactionType, [...RULE_TRANSACTION_TYPES]),
  );
}

export async function listTypeRules(
  ownerId: string,
  executor: Db | DbTransaction = getDb(),
): Promise<TypeRule[]> {
  const rows = await (executor as Db)
    .select({
      id: financeRules.id,
      value: financeRules.value,
      transactionType: financeRules.transactionType,
    })
    .from(financeRules)
    .where(typeRuleConditions(ownerId));

  return rows.flatMap((row) =>
    row.transactionType !== null && isRuleTransactionType(row.transactionType)
      ? [{ id: row.id, value: row.value, transactionType: row.transactionType }]
      : [],
  );
}

/**
 * The owner just picked `transactionType` for a transaction with this
 * description. Remember it:
 *
 *   transfer / card payment → upsert a rule for the description's stable
 *                             prefix (the latest pick wins, like categories)
 *   anything else           → drop the rule that would have typed it, so the
 *                             next import does not repeat what was corrected
 *
 * A description with no safe prefix (too short) teaches nothing.
 */
export async function rememberTypeChoice(
  tx: DbTransaction,
  ownerId: string,
  description: string,
  transactionType: string,
): Promise<void> {
  const rules = await listTypeRules(ownerId, tx);

  if (!isRuleTransactionType(transactionType)) {
    const matched = matchTypeRule(description, rules);
    if (matched)
      await tx
        .delete(financeRules)
        .where(and(eq(financeRules.id, matched.id), eq(financeRules.ownerId, ownerId)));
    return;
  }

  const prefix = rulePrefixFromDescription(description);
  if (prefix === null) return;

  const existing = rules.find((rule) => rule.value.toLowerCase() === prefix.toLowerCase());
  if (existing) {
    if (existing.transactionType !== transactionType) {
      await tx
        .update(financeRules)
        .set({ transactionType, updatedAt: new Date() })
        .where(and(eq(financeRules.id, existing.id), eq(financeRules.ownerId, ownerId)));
    }
    return;
  }

  await tx.insert(financeRules).values({
    ownerId,
    name: `Always ${transactionType === 'transfer' ? 'a transfer' : 'a card payment'}`,
    field: 'description',
    operator: 'starts_with',
    value: prefix,
    transactionType,
  });
}

/** Bookkeeping only: how often each rule has applied, for a future rules screen. */
export async function recordTypeRuleMatches(
  tx: DbTransaction,
  ownerId: string,
  ruleIds: readonly string[],
): Promise<void> {
  const counts = new Map<string, number>();
  for (const id of ruleIds) counts.set(id, (counts.get(id) ?? 0) + 1);

  for (const [id, count] of counts) {
    await tx
      .update(financeRules)
      .set({ matchCount: sql`${financeRules.matchCount} + ${count}`, lastMatchedAt: new Date() })
      .where(and(eq(financeRules.id, id), eq(financeRules.ownerId, ownerId)));
  }
}
