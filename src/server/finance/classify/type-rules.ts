/**
 * Remembered type choices — the owner's explicit "this description is always a
 * card payment / a transfer" rules (2026-11-30). Pure; the storage is
 * `finance_rules` (`db/finance/type-rules.ts`).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS SATISFIES INVARIANT 5. Transfers and card payments vanish from every
 * total, so CLAUDE.md allows them only on deterministic evidence: "an explicit
 * user rule, a qualified counterpart match, or explicit review confirmation".
 * A rule here exists ONLY because the owner picked that type for a transaction
 * by hand, with the owner's standing instruction (2026-11-30) that such a pick
 * be remembered. Matching is an exact, case-insensitive prefix of the bank's
 * own text — no scoring, no fuzziness, no keyword guess.
 *
 * WHY A PREFIX, NOT THE MERCHANT KEY. BoA's transfer lines carry a fresh
 * confirmation code every month ("Online scheduled transfer to SAV 4412
 * Confirmation# 20448772"). The stable part is everything before it, and that
 * part names the destination account, which is exactly the identity the rule
 * is about. `merchant_key` is tuned for categorization and may evolve.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type RuleTransactionType = 'transfer' | 'credit_card_payment';

export const RULE_TRANSACTION_TYPES: readonly RuleTransactionType[] = [
  'transfer',
  'credit_card_payment',
];

export function isRuleTransactionType(type: string): type is RuleTransactionType {
  return (RULE_TRANSACTION_TYPES as readonly string[]).includes(type);
}

export interface TypeRule {
  readonly id: string;
  /** The description prefix, as stored. */
  readonly value: string;
  readonly transactionType: RuleTransactionType;
}

/** Shorter than this, a prefix is too broad to trust ("PAYMENT"). */
const MIN_PREFIX_LENGTH = 8;

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The stable part of a description: everything before the first token that
 * changes per transaction — a confirmation code, an ACH detail field, or a
 * date. `null` when what remains is too short to be a safe rule.
 *
 *   "Online scheduled transfer to SAV 4412 Confirmation# 20448772"
 *        → "Online scheduled transfer to SAV 4412"
 *   "PAYMENT FROM CHK 2288 CONF#4p9dnrwz6"     → "PAYMENT FROM CHK 2288"
 *   "VENMO *JANE DOE 10/29 PMNT SENT Visa ..." → "VENMO *JANE DOE"
 *   "ACME CO DES:PAYROLL ID:123 INDN:DOE"      → "ACME CO"
 */
export function rulePrefixFromDescription(description: string): string | null {
  const text = collapse(description);
  const cut = /\s*(?:confirmation#|conf#|\bdes:|\bid:|\bindn:|\s\d{2}\/\d{2}\b)/i.exec(text);
  const prefix = collapse((cut ? text.slice(0, cut.index) : text).replace(/[\s;,.-]+$/, ''));
  return prefix.length >= MIN_PREFIX_LENGTH ? prefix : null;
}

/**
 * The rule that applies to `description`, or null. Longest matching prefix
 * wins, so a specific rule ("…transfer to SAV 4412") beats a broader one the
 * owner may also have ("Online scheduled transfer").
 */
export function matchTypeRule(description: string, rules: readonly TypeRule[]): TypeRule | null {
  const text = collapse(description).toLowerCase();
  let best: TypeRule | null = null;
  for (const rule of rules) {
    const prefix = collapse(rule.value).toLowerCase();
    if (prefix.length < MIN_PREFIX_LENGTH || !text.startsWith(prefix)) continue;
    if (best === null || prefix.length > collapse(best.value).length) best = rule;
  }
  return best;
}
