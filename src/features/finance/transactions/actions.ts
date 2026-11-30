'use server';

import { z } from 'zod';

import { requireOwner } from '@/server/auth/owner';
import { CategoryNotApplicableError, NotFoundError } from '@/server/db/finance/errors';
import {
  bulkUpdateCategory,
  previewMerchantRule,
  type MerchantRulePreview,
  updateTransactionCategory,
  updateTransactionMerchant,
  updateTransactionNote,
  updateTransactionType,
} from '@/server/db/finance/transactions';
import { MANUAL_TRANSACTION_TYPES } from '@/server/finance/classify/manual';
import { revalidateTransactionSurfaces } from '../revalidate';
import { type ActionResult, type BulkActionResult, fail, ok } from './action-result';

/**
 * Server Actions for inline transaction editing. Every one begins with
 * `await requireOwner()` — see account-actions.ts for why that cannot be
 * delegated to a layout.
 *
 * These are thin, feature-local wrappers — like every other actions.ts in
 * this codebase — around the exact M7 mutation functions
 * (`updateTransactionCategory` / `updateTransactionType`) plus their
 * round-2 siblings (`updateTransactionMerchant` / `updateTransactionNote`),
 * unmodified. That is what carries over the counterpart unlink, `type_source
 * = 'manual_confirmation'`, and opt-in remember-merchant semantics with zero
 * new business logic.
 *
 * Used from THREE surfaces — the Transactions ledger, the Monthly grid's
 * drill-down dialog and the review queue. All three are revalidated together
 * by `revalidateTransactionSurfaces`.
 *
 * Every caller passes `rememberMerchant: true`: since 2026-11-30 a category the
 * owner picks by hand always teaches future imports, on every page. Before
 * that, Review had an opt-in checkbox and Transactions remembered only if the
 * "apply to this merchant" dialog appeared AND was accepted — while that dialog
 * told the owner future imports would follow "either way". See FINANCE.md.
 */

const transactionIdSchema = z.string().uuid();
const categoryIdSchema = z.string().uuid();
const transactionTypeSchema = z.enum(MANUAL_TRANSACTION_TYPES);

function toResult(error: unknown): ActionResult {
  if (error instanceof NotFoundError || error instanceof CategoryNotApplicableError) return fail(error.message);
  // A bug or a security refusal. Let it propagate rather than rendering it as
  // a field error.
  throw error;
}

export async function updateTransactionCategoryAction(
  transactionId: string,
  categoryId: string | null,
  rememberMerchant: boolean,
): Promise<ActionResult> {
  const owner = await requireOwner();

  try {
    await updateTransactionCategory(
      owner.userId,
      transactionIdSchema.parse(transactionId),
      categoryId === null ? null : categoryIdSchema.parse(categoryId),
      z.boolean().parse(rememberMerchant),
    );
  } catch (error) {
    return toResult(error);
  }

  revalidateTransactionSurfaces();
  return ok();
}

export async function updateTransactionTypeAction(
  transactionId: string,
  transactionType: string,
): Promise<ActionResult> {
  const owner = await requireOwner();

  try {
    await updateTransactionType(
      owner.userId,
      transactionIdSchema.parse(transactionId),
      transactionTypeSchema.parse(transactionType),
    );
  } catch (error) {
    return toResult(error);
  }

  revalidateTransactionSurfaces();
  return ok();
}

/** Display-name correction only — see `updateTransactionMerchant`'s own doc comment. */
export async function updateTransactionMerchantAction(
  transactionId: string,
  normalizedMerchant: string,
): Promise<ActionResult> {
  const owner = await requireOwner();

  const trimmed = z.string().max(200).parse(normalizedMerchant).trim();

  try {
    await updateTransactionMerchant(owner.userId, transactionIdSchema.parse(transactionId), trimmed === '' ? null : trimmed);
  } catch (error) {
    return toResult(error);
  }

  revalidateTransactionSurfaces();
  return ok();
}

export async function updateTransactionNoteAction(transactionId: string, note: string): Promise<ActionResult> {
  const owner = await requireOwner();

  const trimmed = z.string().max(2000).parse(note).trim();

  try {
    await updateTransactionNote(owner.userId, transactionIdSchema.parse(transactionId), trimmed === '' ? null : trimmed);
  } catch (error) {
    return toResult(error);
  }

  revalidateTransactionSurfaces();
  return ok();
}

/**
 * What a "…and every other transaction from this merchant" rule would change,
 * before it changes anything.
 *
 * Read-only. The apply step is a SEPARATE action taking explicit ids, so the
 * owner can only ever commit to a set they were shown — nothing is inferred
 * between preview and write, and a merchant whose transactions changed in
 * between simply is not in the id list.
 */
export async function previewMerchantRuleAction(
  transactionId: string,
  categoryId: string,
  /** What the subject was categorized as a moment ago — see `previewMerchantRule` on why this decides what is pre-ticked. */
  fromCategoryId: string | null,
): Promise<
  | { readonly ok: true; readonly preview: MerchantRulePreview | null }
  | { readonly ok: false; readonly error: string }
> {
  const owner = await requireOwner();

  try {
    const preview = await previewMerchantRule(
      owner.userId,
      transactionIdSchema.parse(transactionId),
      categoryIdSchema.parse(categoryId),
      fromCategoryId === null ? null : categoryIdSchema.parse(fromCategoryId),
    );
    return { ok: true, preview };
  } catch (error) {
    const result = toResult(error);
    return { ok: false, error: result.ok ? 'Could not read this merchant.' : result.error };
  }
}

/**
 * Applies the rule to an EXPLICIT list of transaction ids, then remembers the
 * merchant so future imports land in the same place.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS REWRITES HISTORY, WHICH IS THE POINT AND ALSO THE RISK.
 *
 * Re-filing past transactions changes every monthly total those rows appear in.
 * That is exactly what the owner asked for — a fifth of their spending sat in
 * "Other" because a categorization decision could only ever apply forward — but
 * it means the write must never be broader than what was previewed. Hence ids,
 * not a merchant key: the server re-derives nothing.
 *
 * `bulkUpdateCategory` is reused rather than reimplemented; it already sets
 * `categorization_source = 'manual'` and `review_status = 'confirmed'` together,
 * which is the pairing CLAUDE.md records as easy to get wrong (a write that
 * "only touches its own fields" stranding a row whose review status was
 * computed under an assumption it just falsified).
 * ─────────────────────────────────────────────────────────────────────────────
 */
export async function applyMerchantRuleAction(
  transactionIds: readonly string[],
  categoryId: string,
): Promise<{ readonly ok: true; readonly updatedCount: number } | { readonly ok: false; readonly error: string }> {
  const owner = await requireOwner();

  try {
    const ids = z.array(transactionIdSchema).max(1000).parse(transactionIds);
    const updatedCount = await bulkUpdateCategory(owner.userId, ids, categoryIdSchema.parse(categoryId), true);
    revalidateTransactionSurfaces();
    return { ok: true, updatedCount };
  } catch (error) {
    const result = toResult(error);
    return { ok: false, error: result.ok ? 'Could not apply that rule.' : result.error };
  }
}

/**
 * Bulk category assignment for the rows the owner ticked — moved here from the
 * retired Review page (2026-11-30), whose to-do list is now the Transactions
 * "Needs category" filter.
 *
 * Always remembers the merchants, like every hand-picked category. A transfer
 * or card payment in the selection is skipped, not filed; the returned count
 * says how many really changed.
 */
export async function bulkUpdateCategoryAction(
  transactionIds: readonly string[],
  categoryId: string,
): Promise<BulkActionResult> {
  const owner = await requireOwner();

  try {
    const ids = z.array(transactionIdSchema).min(1).max(1000).parse(transactionIds);
    const updatedCount = await bulkUpdateCategory(owner.userId, ids, categoryIdSchema.parse(categoryId), true);
    revalidateTransactionSurfaces();
    return { ok: true, updatedCount };
  } catch (error) {
    if (error instanceof NotFoundError) return { ok: false, error: error.message };
    throw error;
  }
}
