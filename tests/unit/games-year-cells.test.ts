import { describe, expect, it } from 'vitest';

import type { GameDlcRow } from '@/server/games/dlc';
import type { PlayYearRow } from '@/server/games/play-years';
import { type GameStatRow, buildYearlyBreakdown } from '@/server/games/stats';
import { type YearCellColumn, type YearCellRow, buildYearCell } from '@/server/games/year-cells';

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

/**
 * Every shape the table handles: a plain game, a game split across two years
 * (with and without a trophy split), a split that falls short (unattributed),
 * a split that overshoots, a no-year game, a collection whose members carry
 * the hours (the wrapper arrives with none, as `collectionAdjustedRows`
 * leaves it), an unsplit collection whose lump lives on the wrapper, and DLC
 * played in a later year.
 */
const rows: GameStatRow[] = [
  game({ id: 'plain', title: 'Plain', firstPlayedYear: 2024, hoursTenths: 120, achievementsUnlocked: 10 }),
  game({ id: 'split', title: 'Split', firstPlayedYear: 2023, hoursTenths: 500, achievementsUnlocked: 40 }),
  game({ id: 'short', title: 'Short', firstPlayedYear: 2024, hoursTenths: 300, achievementsUnlocked: 5 }),
  game({ id: 'over', title: 'Over', firstPlayedYear: 2025, hoursTenths: 50 }),
  game({ id: 'retro', title: 'Retro', hoursTenths: 77, achievementsUnlocked: 3 }),
  game({ id: 'set', title: 'Set', firstPlayedYear: 2024, priceCents: 4000 }),
  game({ id: 'm1', title: 'Member One', collectionId: 'set', firstPlayedYear: 2024, hoursTenths: 90, achievementsUnlocked: 12 }),
  game({ id: 'm2', title: 'Member Two', collectionId: 'set', firstPlayedYear: 2025, hoursTenths: 60, achievementsUnlocked: 8 }),
  game({ id: 'lump', title: 'Lump Set', firstPlayedYear: 2025, hoursTenths: 200, achievementsUnlocked: 30 }),
  game({ id: 'l1', title: 'Lump One', collectionId: 'lump', firstPlayedYear: 2025 }),
  game({ id: 'nohours', title: 'No Hours', firstPlayedYear: 2025 }),
];

const playYears: PlayYearRow[] = [
  { gameId: 'split', year: 2023, hoursTenths: 300, achievementsUnlocked: 25 },
  { gameId: 'split', year: 2024, hoursTenths: 200, achievementsUnlocked: 15 },
  { gameId: 'short', year: 2024, hoursTenths: 250, achievementsUnlocked: null },
  { gameId: 'over', year: 2025, hoursTenths: 80, achievementsUnlocked: null },
];

const dlc: GameDlcRow[] = [
  {
    id: 'd1',
    gameId: 'split',
    name: 'Expansion',
    year: 2025,
    hoursTenths: 45,
    priceCents: 1999,
    achievementsUnlocked: 6,
    achievementsTotal: 10,
  },
  {
    id: 'd2',
    gameId: 'plain',
    name: 'Small Pack',
    year: 2024,
    hoursTenths: 15,
    priceCents: null,
    achievementsUnlocked: null,
    achievementsTotal: null,
  },
];

const table = buildYearlyBreakdown(rows, playYears, dlc);
const cell = (row: YearCellRow, column: YearCellColumn) => buildYearCell(rows, playYears, dlc, row, column);
const sum = (row: YearCellRow, column: YearCellColumn): number =>
  cell(row, column).reduce((total, entry) => total + entry.value, 0);

describe('buildYearCell', () => {
  it('adds up to the table, cell for cell, in every year row', () => {
    for (const yearRow of table.rows) {
      expect(cell(yearRow.year, 'started'), `${yearRow.year} started`).toHaveLength(yearRow.startedCount);
      expect(cell(yearRow.year, 'played'), `${yearRow.year} played`).toHaveLength(yearRow.playedCount);
      expect(sum(yearRow.year, 'hours'), `${yearRow.year} hours`).toBe(yearRow.hoursTenths);
      expect(sum(yearRow.year, 'achievements'), `${yearRow.year} trophies`).toBe(yearRow.achievements);
    }
  });

  it('adds up to the No year and Unattributed rows', () => {
    expect(cell('no-year', 'started')).toHaveLength(table.noYear.games);
    expect(sum('no-year', 'hours')).toBe(table.noYear.hoursTenths);
    expect(sum('no-year', 'achievements')).toBe(table.noYear.achievements);
    expect(sum('unattributed', 'hours')).toBe(table.unattributedTenths);
  });

  it('adds up to the Total row, which equals every game’s lifetime figure', () => {
    const years = table.rows;
    expect(cell('total', 'started')).toHaveLength(
      years.reduce((n, row) => n + row.startedCount, table.noYear.games),
    );
    expect(sum('total', 'hours')).toBe(
      years.reduce((n, row) => n + row.hoursTenths, table.noYear.hoursTenths + table.unattributedTenths),
    );
    expect(sum('total', 'achievements')).toBe(
      years.reduce((n, row) => n + row.achievements, table.noYear.achievements),
    );
    // Lifetime = base + DLC: Split is 50h + 4.5h of DLC, with nothing "of" a bigger total.
    const split = cell('total', 'hours').find((entry) => entry.gameId === 'split')!;
    expect(split.value).toBe(545);
    expect(split.ofTotal).toBeNull();
    expect(split.lines).toEqual([
      { dlcName: null, value: 500 },
      { dlcName: 'Expansion', value: 45 },
    ]);
  });

  it('shows a split game’s share of the year and what it is out of', () => {
    const entry = cell(2024, 'hours').find((candidate) => candidate.gameId === 'split')!;
    expect(entry.value).toBe(200);
    expect(entry.ofTotal).toBe(545);
  });

  it('lists a game played only through its DLC in that year, with the DLC as its line', () => {
    const entry = cell(2025, 'hours').find((candidate) => candidate.gameId === 'split')!;
    expect(entry.value).toBe(45);
    expect(entry.lines).toEqual([{ dlcName: 'Expansion', value: 45 }]);
    expect(cell(2025, 'played').map((candidate) => candidate.gameId)).toContain('split');
  });

  it('never counts a collection wrapper as started, but lists an unsplit set’s hours on the set', () => {
    expect(cell(2024, 'started').map((entry) => entry.gameId)).not.toContain('set');
    expect(cell(2025, 'started').map((entry) => entry.gameId)).not.toContain('lump');
    expect(cell(2025, 'hours').map((entry) => entry.gameId)).toContain('lump');
    expect(cell(2025, 'hours').map((entry) => entry.gameId)).not.toContain('set');
  });

  it('shows the overshoot of a split as a negative unattributed figure', () => {
    const over = cell('unattributed', 'hours').find((entry) => entry.gameId === 'over')!;
    expect(over.value).toBe(-30);
    expect(over.ofTotal).toBeNull();
  });

  it('sorts by contribution, biggest first, and Started alphabetically', () => {
    const values = cell(2024, 'hours').map((entry) => entry.value);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    const titles = cell('total', 'started').map((entry) => entry.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
  });

  it('has no Played list outside a year — the table shows a dash there', () => {
    expect(cell('total', 'played')).toEqual([]);
    expect(cell('no-year', 'played')).toEqual([]);
  });
});
