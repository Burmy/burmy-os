/**
 * M7's one piece of decision logic: when does an OWNER-DRIVEN correction
 * resolve a transaction, versus leave it needing more?
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * NO CONFIRMED-BUT-UNCATEGORIZED SPENDING
 *
 * `finance_categories` is the row axis of M8's monthly grid, so a `confirmed`
 * expense with no category would have nowhere trustworthy to appear. The rule
 * (owner instruction, M7): confirmed requires a category, UNLESS the
 * transaction is one of the three EXCLUSIONARY types — those never appear in
 * a spending category total in the first place (that is what exclusionary
 * means), so requiring a category from them would serve nothing.
 *
 * (Amended 2026-11-30: the exemption is now transfers, card payments and
 * income — not "the three exclusionary types". See `reviewStatusForCorrection`.)
 *
 * This is the only thing that decides whether an M7 action lands on
 * `confirmed` or leaves a row at `needs_review`. It is deliberately NOT the
 * same rule as `import/staging.ts`'s `reviewStatusFor` — that one is about
 * whether a category came from the OWNER or from memory (`confirmed` vs
 * `auto`); this one is about whether `confirmed` is reachable AT ALL without
 * one. `reviewStatusFor` still governs a transaction reverting to its default
 * type when a counterpart pair is unlinked, below — that transaction is
 * reverting, not being corrected, so its status should reflect whatever
 * categorization it already had, not this rule.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * The types an owner can pick by hand — six of the eight the column accepts.
 *
 * `adjustment` and `fee` are left out. `adjustment` is internal bookkeeping (a
 * balance correction), not a kind of transaction anyone picks. `fee` was
 * pickable until 2026-11-30 and was dropped on the owner's "keep it simple"
 * instruction: it is counted exactly like `expense` everywhere (same grid
 * total, same category column), so the choice only ever added a seventh row to
 * every type menu. No transaction carried it when it was dropped. Both stay in
 * the database enum and in `TRANSACTION_TYPE_LABELS`, so an old row still
 * displays correctly.
 *
 * This is the SAME list the type pickers render and the Server Actions'
 * Zod validation accepts — the UI cannot offer, and the server cannot accept,
 * anything outside it.
 */
export const MANUAL_TRANSACTION_TYPES = [
  'expense',
  'income',
  'refund',
  'credit_card_payment',
  'transfer',
  'investment',
] as const;

export type ManualTransactionType = (typeof MANUAL_TRANSACTION_TYPES)[number];

/**
 * Types that never appear in any total — the owner's own money moving between
 * their own accounts. A category on one of these would file it into a grid
 * column it never reaches, so they do not take one: the pickers show "—",
 * changing a row TO one of these clears its category, and every category write
 * refuses them.
 *
 * `investment` is deliberately NOT here. It is excluded from Expenses but IS
 * counted in Total Expenditure, in its own category column (e.g. "Stocks") — so
 * it needs a category exactly like an expense does.
 */
export const CATEGORYLESS_TRANSACTION_TYPES = ['transfer', 'credit_card_payment'] as const;

export function takesCategory(transactionType: string): boolean {
  return !(CATEGORYLESS_TRANSACTION_TYPES as readonly string[]).includes(transactionType);
}

/**
 * The result of an OWNER-DRIVEN category or type correction — never `'auto'`,
 * which is reserved for the system's own classification (M6). An owner acting
 * always produces either a resolved `'confirmed'` or an honest `'needs_review'`.
 *
 * Resolved without a category: transfers and card payments (they take none),
 * and income (the grid's Income total sums by type alone; an income category is
 * an optional breakdown). EVERYTHING ELSE — expense, refund, fee AND investment —
 * needs one, because each lands in a category column of the grid.
 *
 * `investment` used to be resolved without one, as an "exclusionary" type. That
 * was a bug: the grid counts investments in Total Expenditure, so a
 * category-less investment was money in the total that no column showed, and
 * Monthly raised its red "confirmed transactions have no category" banner for a
 * row this very function had just called resolved.
 */
export function reviewStatusForCorrection(
  categoryId: string | null,
  transactionType: string,
): 'confirmed' | 'needs_review' {
  return categoryId !== null || !takesCategory(transactionType) || transactionType === 'income'
    ? 'confirmed'
    : 'needs_review';
}

/** The same rule, as the question the UI asks: should this row be flagged "Needs a category"? */
export function needsCategory(categoryId: string | null, transactionType: string): boolean {
  return reviewStatusForCorrection(categoryId, transactionType) === 'needs_review';
}

/**
 * All 8 real `transaction_type` values, for DISPLAY — unlike
 * `MANUAL_TRANSACTION_TYPES`, which deliberately excludes `adjustment` from
 * what an owner can newly PICK. M8's drill-down can show a transaction of any
 * real type (an old `adjustment` row included), so it needs a label for all
 * of them, not just the pickable seven.
 */
export const TRANSACTION_TYPE_LABELS: Readonly<Record<string, string>> = {
  expense: 'Expense',
  refund: 'Refund',
  fee: 'Fee',
  adjustment: 'Adjustment',
  income: 'Income',
  transfer: 'Transfer',
  credit_card_payment: 'Card payment',
  investment: 'Investment',
};
