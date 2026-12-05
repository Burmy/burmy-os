import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { harness, provisionOwner, resetDatabase } from './harness';

/**
 * The Game of the Year Server Actions (`src/features/games/goty-actions.ts`)
 * end to end, against a real Postgres — including the two unique indexes the
 * table holds (one winner a year, one year a game) and the FK cascade from a
 * deleted game. `next/headers` and `next/cache` are mocked for the reasons
 * `games-actions.test.ts` spells out.
 *
 * `entry-points.test.ts` walks `src/app` only, so the first test here is the
 * owner-boundary check for this file.
 */

const requestHeaders = { current: new Headers() };

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

type GotyActions = typeof import('@/features/games/goty-actions');
type Games = typeof import('@/server/db/games/games');
type Goty = typeof import('@/server/db/games/goty');
type Dlc = typeof import('@/server/db/games/dlc');

let actions: GotyActions;
let games: Games;
let goty: Goty;
let dlc: Dlc;

beforeAll(async () => {
  await harness();
  [actions, games, goty, dlc] = await Promise.all([
    import('@/features/games/goty-actions'),
    import('@/server/db/games/games'),
    import('@/server/db/games/goty'),
    import('@/server/db/games/dlc'),
  ]);
});

beforeEach(async () => {
  await resetDatabase();
  requestHeaders.current = new Headers();
});

/** A game with `hours` hours, all in `year`. */
async function playedIn(ownerId: string, title: string, year: number, hours = 10): Promise<string> {
  const game = await games.createGame(ownerId, {
    title,
    platform: 'ps5',
    firstPlayedYear: year,
    hoursTenths: hours * 10,
  });
  return game.id;
}

describe('owner boundary', () => {
  it('every action refuses when there is no owner on the request', async () => {
    await expect(
      actions.setGameOfTheYearAction(2025, '00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow();
    await expect(actions.clearGameOfTheYearAction(2025)).rejects.toThrow();
  });
});

describe('setGameOfTheYearAction', () => {
  it('crowns a game played that year', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2025);

    expect(await actions.setGameOfTheYearAction(2025, gameId)).toEqual({ ok: true });
    expect(await goty.listGotyPicks(ownerId)).toEqual([{ year: 2025, gameId }]);
    expect(await goty.getGotyYearForGame(ownerId, gameId)).toBe(2025);
  });

  it('refuses a game with no hours in that year, and stores nothing', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2024);

    const result = await actions.setGameOfTheYearAction(2025, gameId);

    expect(result).toEqual({ ok: false, error: 'That game has no hours in 2025.' });
    expect(await goty.listGotyPicks(ownerId)).toEqual([]);
  });

  it('replaces the year’s earlier pick', async () => {
    const ownerId = await provisionOwner();
    const first = await playedIn(ownerId, 'Elden Ring', 2025);
    const second = await playedIn(ownerId, 'Astro Bot', 2025);

    await actions.setGameOfTheYearAction(2025, first);
    expect(await actions.setGameOfTheYearAction(2025, second)).toEqual({ ok: true });

    expect(await goty.listGotyPicks(ownerId)).toEqual([{ year: 2025, gameId: second }]);
  });

  it('lets a game win only one year, and names the year it won', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2024);
    // DLC played in 2025 puts the game in 2025's Played list too.
    await dlc.createDlc(ownerId, gameId, { name: 'Shadow of the Erdtree', year: 2025, hoursTenths: 300 });

    await actions.setGameOfTheYearAction(2024, gameId);
    const result = await actions.setGameOfTheYearAction(2025, gameId);

    expect(result).toEqual({
      ok: false,
      error: 'That game is already your Game of the Year for 2024.',
    });
    expect(await goty.listGotyPicks(ownerId)).toEqual([{ year: 2024, gameId }]);
  });

  it('re-picking the current winner is a no-op, not a conflict', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2025);

    await actions.setGameOfTheYearAction(2025, gameId);
    expect(await actions.setGameOfTheYearAction(2025, gameId)).toEqual({ ok: true });
    expect(await goty.listGotyPicks(ownerId)).toEqual([{ year: 2025, gameId }]);
  });

  it('cannot crown another owner’s game', async () => {
    const ownerId = await provisionOwner();
    const otherId = await provisionOwner('someone-else@example.invalid');
    const theirs = await playedIn(otherId, 'Elden Ring', 2025);

    const result = await actions.setGameOfTheYearAction(2025, theirs);

    expect(result.ok).toBe(false);
    expect(await goty.listGotyPicks(ownerId)).toEqual([]);
    expect(await goty.listGotyPicks(otherId)).toEqual([]);
  });

  it('rejects a malformed id or year without touching the database', async () => {
    await provisionOwner();
    expect((await actions.setGameOfTheYearAction(2025, 'not-a-uuid')).ok).toBe(false);
    expect(
      (await actions.setGameOfTheYearAction(1.5, '00000000-0000-4000-8000-000000000000')).ok,
    ).toBe(false);
  });
});

describe('clearGameOfTheYearAction', () => {
  it('removes the year’s pick; clearing an empty year is fine', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2025);
    await actions.setGameOfTheYearAction(2025, gameId);

    expect(await actions.clearGameOfTheYearAction(2025)).toEqual({ ok: true });
    expect(await goty.listGotyPicks(ownerId)).toEqual([]);
    expect(await actions.clearGameOfTheYearAction(2019)).toEqual({ ok: true });
  });
});

describe('deleting the game', () => {
  it('takes its pick with it', async () => {
    const ownerId = await provisionOwner();
    const gameId = await playedIn(ownerId, 'Elden Ring', 2025);
    await actions.setGameOfTheYearAction(2025, gameId);

    await games.deleteGame(ownerId, gameId);

    expect(await goty.listGotyPicks(ownerId)).toEqual([]);
  });
});
