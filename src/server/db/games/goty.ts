/**
 * Owner-scoped data access for `game_of_the_year`.
 *
 * Same discipline as `dlc.ts`: `ownerId` is the first parameter of every
 * function and goes into every WHERE. Which games MAY win a year is decided
 * in `src/server/games/goty.ts` and checked by the Server Action before it
 * calls `setGotyPick`; the two rules the table itself holds — one winner a
 * year, one year a game — are unique indexes, so they hold under any race.
 */

import { and, asc, eq } from 'drizzle-orm';

import { getDb } from '@/server/db';
import { gameOfTheYear, games } from '@/server/db/schema';
import type { GotyPick } from '@/server/games/goty';

import { GameAlreadyGotyError, GameNotFoundError, isUniqueViolation } from './errors';

export type { GotyPick } from '@/server/games/goty';

export async function listGotyPicks(ownerId: string): Promise<GotyPick[]> {
  return getDb()
    .select({ year: gameOfTheYear.year, gameId: gameOfTheYear.gameId })
    .from(gameOfTheYear)
    .where(eq(gameOfTheYear.ownerId, ownerId))
    .orderBy(asc(gameOfTheYear.year));
}

/** The year this game won, or `null` — for the side panel's badge. */
export async function getGotyYearForGame(ownerId: string, gameId: string): Promise<number | null> {
  const [row] = await getDb()
    .select({ year: gameOfTheYear.year })
    .from(gameOfTheYear)
    .where(and(eq(gameOfTheYear.ownerId, ownerId), eq(gameOfTheYear.gameId, gameId)))
    .limit(1);
  return row?.year ?? null;
}

/**
 * Makes `gameId` the winner for `year`, replacing any earlier pick for that
 * year. Picking the year's current winner again is a no-op.
 *
 * Replace = delete then insert, in one transaction: an `ON CONFLICT (year)`
 * upsert would also work for the year index, but the game index can conflict
 * too and the two need different answers.
 */
export async function setGotyPick(ownerId: string, year: number, gameId: string): Promise<void> {
  const db = getDb();
  try {
    await db.transaction(async (tx) => {
      const [game] = await tx
        .select({ id: games.id })
        .from(games)
        .where(and(eq(games.id, gameId), eq(games.ownerId, ownerId)))
        .limit(1);
      if (!game) throw new GameNotFoundError();

      await tx
        .delete(gameOfTheYear)
        .where(and(eq(gameOfTheYear.ownerId, ownerId), eq(gameOfTheYear.year, year)));
      await tx.insert(gameOfTheYear).values({ ownerId, year, gameId });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new GameAlreadyGotyError(await getGotyYearForGame(ownerId, gameId));
    }
    throw error;
  }
}

/** Clears the year's pick. Clearing a year with no pick is a no-op, not an error. */
export async function clearGotyPick(ownerId: string, year: number): Promise<void> {
  await getDb()
    .delete(gameOfTheYear)
    .where(and(eq(gameOfTheYear.ownerId, ownerId), eq(gameOfTheYear.year, year)));
}
