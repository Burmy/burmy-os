import { describe, expect, it } from 'vitest';

import type { GameDlcRow } from '@/server/games/dlc';
import { buildGotyYears, gotyRefusal } from '@/server/games/goty';
import type { PlayYearRow } from '@/server/games/play-years';
import type { GameStatRow } from '@/server/games/stats';
import { buildYearCell } from '@/server/games/year-cells';

function game(overrides: Partial<GameStatRow> & { id: string }): GameStatRow {
  return {
    title: overrides.id,
    platform: 'ps5',
    ownership: 'digital',
    developer: null,
    publisher: null,
    genre: null,
    coverUrl: null,
    status: 'played',
    rating: null,
    hoursTenths: null,
    firstPlayedYear: null,
    achievementsUnlocked: null,
    achievementsTotal: null,
    platinum: false,
    metacritic: null,
    priceCents: null,
    collectionId: null,
    ...overrides,
  };
}

/** A split game (2023 + 2024), a 2024 game, a 2025 game with DLC, a no-year game. */
const rows: GameStatRow[] = [
  game({ id: 'split', title: 'Split', firstPlayedYear: 2023, hoursTenths: 500, rating: 5 }),
  game({ id: 'plain', title: 'Plain', firstPlayedYear: 2024, hoursTenths: 120, rating: 4 }),
  game({ id: 'late', title: 'Late', firstPlayedYear: 2025, hoursTenths: 80 }),
  game({ id: 'retro', title: 'Retro', hoursTenths: 77 }),
];

const playYears: PlayYearRow[] = [
  { gameId: 'split', year: 2023, hoursTenths: 300, achievementsUnlocked: null },
  { gameId: 'split', year: 2024, hoursTenths: 200, achievementsUnlocked: null },
];

const dlc: GameDlcRow[] = [
  {
    id: 'd1',
    gameId: 'late',
    name: 'Expansion',
    year: 2025,
    hoursTenths: 40,
    priceCents: null,
    achievementsUnlocked: null,
    achievementsTotal: null,
  },
];

describe('buildGotyYears', () => {
  it('gives every year with a game played a card, newest first, and marks the current one', () => {
    const years = buildGotyYears(rows, playYears, dlc, [], 2025);

    expect(years.map((year) => year.year)).toEqual([2025, 2024, 2023]);
    expect(years.map((year) => year.inProgress)).toEqual([true, false, false]);
    expect(years.every((year) => year.winner === null && !year.stale)).toBe(true);
  });

  it('offers exactly the year table’s Played list, most hours that year first', () => {
    const [, y2024] = buildGotyYears(rows, playYears, dlc, [], 2025);

    expect(y2024?.candidates.map((candidate) => [candidate.gameId, candidate.hoursTenths])).toEqual([
      ['split', 200],
      ['plain', 120],
    ]);
    expect(y2024?.candidates.map((candidate) => candidate.gameId)).toEqual(
      buildYearCell(rows, playYears, dlc, 2024, 'played').map((entry) => entry.gameId),
    );
  });

  it('counts a year’s DLC in that year’s hours', () => {
    const [y2025] = buildGotyYears(rows, playYears, dlc, [], 2025);
    expect(y2025?.candidates).toEqual([expect.objectContaining({ gameId: 'late', hoursTenths: 120 })]);
  });

  it('shows the winner with its hours in THAT year and its rating', () => {
    const years = buildGotyYears(rows, playYears, dlc, [{ year: 2024, gameId: 'split' }], 2025);
    const y2024 = years.find((year) => year.year === 2024);

    expect(y2024?.winner).toEqual({
      gameId: 'split',
      title: 'Split',
      platform: 'ps5',
      coverUrl: null,
      rating: 5,
      hoursTenths: 200,
    });
    expect(y2024?.stale).toBe(false);
  });

  it('greys out a game in other years once it has won one', () => {
    const years = buildGotyYears(rows, playYears, dlc, [{ year: 2024, gameId: 'split' }], 2025);

    const in2023 = years.find((year) => year.year === 2023)?.candidates.find((c) => c.gameId === 'split');
    const in2024 = years.find((year) => year.year === 2024)?.candidates.find((c) => c.gameId === 'split');
    expect(in2023?.wonYear).toBe(2024);
    // Not greyed out in the year it won — it is that year's current pick.
    expect(in2024?.wonYear).toBeNull();
  });

  it('keeps a pick that no longer qualifies, flagged stale, with no hours', () => {
    // `plain` won 2023, but it has no hours in 2023 (it was played in 2024).
    const years = buildGotyYears(rows, playYears, dlc, [{ year: 2023, gameId: 'plain' }], 2025);
    const y2023 = years.find((year) => year.year === 2023);

    expect(y2023?.winner?.gameId).toBe('plain');
    expect(y2023?.winner?.hoursTenths).toBeNull();
    expect(y2023?.stale).toBe(true);
  });

  it('gives a stale pick a card even when nothing else was played that year', () => {
    const years = buildGotyYears(rows, playYears, dlc, [{ year: 2019, gameId: 'retro' }], 2025);

    expect(years.map((year) => year.year)).toEqual([2025, 2024, 2023, 2019]);
    const y2019 = years.at(-1);
    expect(y2019?.stale).toBe(true);
    expect(y2019?.candidates).toEqual([]);
  });

  it('ignores a pick whose game is gone', () => {
    const years = buildGotyYears(rows, playYears, dlc, [{ year: 2024, gameId: 'deleted' }], 2025);
    expect(years.find((year) => year.year === 2024)?.winner).toBeNull();
  });

  it('returns nothing for a library with no hours anywhere', () => {
    expect(buildGotyYears([game({ id: 'x', firstPlayedYear: 2024 })], [], [], [], 2025)).toEqual([]);
  });
});

describe('gotyRefusal', () => {
  it('allows a game played that year, including through a split', () => {
    expect(gotyRefusal(rows, playYears, dlc, 2023, 'split')).toBeNull();
    expect(gotyRefusal(rows, playYears, dlc, 2024, 'split')).toBeNull();
  });

  it('refuses a game with no hours in that year, and a no-year game for any year', () => {
    expect(gotyRefusal(rows, playYears, dlc, 2025, 'plain')).toBe('That game has no hours in 2025.');
    expect(gotyRefusal(rows, playYears, dlc, 2024, 'retro')).toBe('That game has no hours in 2024.');
  });
});
