import { describe, expect, it } from 'vitest';

import type { GameDlcRow } from '@/server/games/dlc';
import { type GameStatRow, buildBreakdowns } from '@/server/games/stats';

function game(overrides: Partial<GameStatRow> & { id: string }): GameStatRow {
  return {
    title: overrides.id,
    platform: 'ps5',
    ownership: null,
    developer: null,
    publisher: null,
    genre: null,
    coverUrl: null,
    status: 'played',
    rating: null,
    hoursTenths: null,
    firstPlayedYear: 2025,
    achievementsUnlocked: null,
    achievementsTotal: null,
    platinum: false,
    metacritic: null,
    priceCents: null,
    collectionId: null,
    ...overrides,
  };
}

const rows: GameStatRow[] = [
  game({ id: 'a', platform: 'steam', ownership: 'digital', genre: 'Shooter', rating: 4, hoursTenths: 20 }),
  game({ id: 'b', platform: 'steam', ownership: 'digital', genre: 'Puzzle', rating: 5, hoursTenths: 10 }),
  game({ id: 'c', platform: 'ps5', ownership: 'physical', genre: 'Shooter, Adventure', rating: 5, hoursTenths: 900 }),
  // A disc holding two titles: the set carries the ownership, its titles the hours.
  game({ id: 'set', platform: 'ps4', ownership: 'physical' }),
  game({ id: 'm', platform: 'ps4', collectionId: 'set', rating: 3, hoursTenths: 50 }),
  game({ id: 'n', platform: 'ps4', collectionId: 'set', hoursTenths: 0 }),
];

const dlc: GameDlcRow[] = [
  {
    id: 'd',
    gameId: 'a',
    name: 'Pack',
    year: 2025,
    hoursTenths: 5,
    priceCents: null,
    achievementsUnlocked: null,
    achievementsTotal: null,
  },
];

const { games, hours } = buildBreakdowns(rows, dlc);
const counts = (slices: readonly { key: string; count: number }[]): Record<string, number> =>
  Object.fromEntries(slices.map((slice) => [slice.key, slice.count]));

describe('buildBreakdowns', () => {
  it('counts games without the collection wrapper', () => {
    expect(counts(games.platforms)).toEqual({ steam: 2, ps5: 1, ps4: 2 });
  });

  it('counts ownership per purchase, so the set counts once and its titles not at all', () => {
    expect(counts(games.ownership)).toEqual({ digital: 2, physical: 2 });
  });

  it('sums hours instead, DLC included, and drops a platform nobody played', () => {
    expect(counts(hours.platforms)).toEqual({ ps5: 900, steam: 35, ps4: 50 });
    expect(hours.platforms[0]!.key).toBe('ps5');
  });

  it('gives a title inside a set the set’s ownership when counting hours', () => {
    expect(counts(hours.ownership)).toEqual({ physical: 950, digital: 35 });
  });

  it('credits a multi-genre game’s hours to each of its genres', () => {
    expect(counts(hours.genres)).toEqual({ Shooter: 925, Adventure: 900, Puzzle: 10 });
  });

  it('always returns five rating buckets in order, zeros included', () => {
    expect(games.ratings.map((bucket) => [bucket.label, bucket.count])).toEqual([
      ['1★', 0],
      ['2★', 0],
      ['3★', 1],
      ['4★', 1],
      ['5★', 2],
    ]);
    expect(hours.ratings.map((bucket) => bucket.count)).toEqual([0, 0, 50, 25, 910]);
  });
});
