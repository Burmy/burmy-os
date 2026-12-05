'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireOwner } from '@/server/auth/owner';
import { listDlc } from '@/server/db/games/dlc';
import { GameAlreadyGotyError, GameNotFoundError } from '@/server/db/games/errors';
import { listGameStatRows } from '@/server/db/games/games';
import { clearGotyPick, listGotyPicks, setGotyPick } from '@/server/db/games/goty';
import { listPlayYears } from '@/server/db/games/play-years';
import { type GotyYear, buildGotyYears, gotyRefusal } from '@/server/games/goty';
import { type ActionResult, fail, ok } from './action-result';

/**
 * Server Actions for the Game of the Year tab (`/games/goty`).
 *
 * Every one begins with `await requireOwner()` — see `game-actions.ts` for why
 * that is the boundary and the proxy is only defense-in-depth.
 *
 * Eligibility is checked HERE, on the server, against the same Played list
 * the picker drew from (`gotyRefusal`). The picker only offers eligible
 * games, but a stale page or a crafted call must not be able to crown a game
 * with no hours in that year.
 */

const idSchema = z.string().uuid();
const yearSchema = z.number().int().min(1970).max(2100);

function toResult(error: unknown): ActionResult {
  if (error instanceof GameAlreadyGotyError) return fail(error.message);
  if (error instanceof GameNotFoundError) return fail(error.message);
  if (error instanceof z.ZodError) return fail('That pick is not valid.');
  throw error;
}

export async function setGameOfTheYearAction(year: number, gameId: string): Promise<ActionResult> {
  const owner = await requireOwner();
  try {
    const parsedYear = yearSchema.parse(year);
    const parsedId = idSchema.parse(gameId);
    const [rows, playYears, dlc] = await Promise.all([
      listGameStatRows(owner.userId),
      listPlayYears(owner.userId),
      listDlc(owner.userId),
    ]);
    const refusal = gotyRefusal(rows, playYears, dlc, parsedYear, parsedId);
    if (refusal !== null) return fail(refusal);
    await setGotyPick(owner.userId, parsedYear, parsedId);
  } catch (error) {
    return toResult(error);
  }
  revalidatePath('/games', 'layout');
  return ok();
}

/**
 * One year's card data — its candidates and current winner — for the picker
 * the game panel opens ("Change", owner 2026-12-04). Fetched on demand, so
 * opening the panel never pays for it. `null` for a year with no card.
 */
export async function getGotyYearAction(year: number): Promise<GotyYear | null> {
  const owner = await requireOwner();
  const parsed = yearSchema.safeParse(year);
  if (!parsed.success) return null;
  const [rows, playYears, dlc, picks] = await Promise.all([
    listGameStatRows(owner.userId),
    listPlayYears(owner.userId),
    listDlc(owner.userId),
    listGotyPicks(owner.userId),
  ]);
  const years = buildGotyYears(rows, playYears, dlc, picks, new Date().getUTCFullYear());
  return years.find((entry) => entry.year === parsed.data) ?? null;
}

export async function clearGameOfTheYearAction(year: number): Promise<ActionResult> {
  const owner = await requireOwner();
  try {
    await clearGotyPick(owner.userId, yearSchema.parse(year));
  } catch (error) {
    return toResult(error);
  }
  revalidatePath('/games', 'layout');
  return ok();
}
