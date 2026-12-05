/**
 * The games behind one number in the Stats page's Year by year table — what
 * opens when the owner clicks a cell (owner, 2026-12-04: "show us where the
 * number is coming from, like we have in Finance").
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ONE LEDGER, TWO READINGS.
 *
 * `buildYearlyBreakdown` sums the library into the table; this module lists it
 * game by game. If the two computed their figures separately they would drift
 * apart the first time one of them changed, and a drill-down that disagrees
 * with the cell it came from is worse than none. So this module builds a flat
 * list of CONTRIBUTIONS — "this game put N hours and T trophies into this
 * row" — from exactly the inputs the table uses (`attributeHours`, the
 * no-year rule, DLC on its own year, the started rule), and
 * `tests/unit/games-year-cells.test.ts` asserts that every cell's entries add
 * up to the table's own figure.
 *
 * Pure TypeScript, no React — same boundary as the rest of `src/server/games/`.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { collectionIdsIn } from './collections';
import { type GameDlcRow, gameTotals, groupDlcByGame } from './dlc';
import { type PlayYearRow, attributeHours } from './play-years';
import type { GameStatRow } from './stats';

/** A row of the table: a year, the no-year games, the unattributed remainder, or the Total. */
export type YearCellRow = number | 'no-year' | 'unattributed' | 'total';

/** A column of the table. */
export type YearCellColumn = 'started' | 'played' | 'hours' | 'achievements';

/** One part of a game's figure: the base game's share, or one DLC. */
export interface YearCellLine {
  /** `null` for the base game; the DLC's name otherwise. */
  readonly dlcName: string | null;
  readonly value: number;
}

export interface YearCellEntry {
  readonly gameId: string;
  readonly title: string;
  readonly platform: GameStatRow['platform'];
  readonly coverUrl: string | null;
  /**
   * What this game added to the cell, in the column's unit: tenths of an hour
   * for Hours AND Played (Played lists the games, the hours say why each one
   * is there), a trophy count for Achievements, 1 for Started.
   */
  readonly value: number;
  /** The parts of `value` — only worth showing when there is more than one, or a DLC. */
  readonly lines: readonly YearCellLine[];
  /**
   * The game's lifetime figure in the same unit (base + every DLC), when the
   * cell holds only PART of it — "120.4h of 212.1h total". Null when the cell
   * holds the whole of it, or for Started.
   */
  readonly ofTotal: number | null;
}

interface Contribution {
  readonly gameId: string;
  readonly row: Exclude<YearCellRow, 'total'>;
  readonly dlcName: string | null;
  readonly hoursTenths: number;
  readonly achievements: number;
}

/** Every number in the table, as the per-game pieces it is made of. */
function contributions(
  rows: readonly GameStatRow[],
  playYears: readonly PlayYearRow[],
  dlc: readonly GameDlcRow[],
): { readonly pieces: readonly Contribution[]; readonly started: ReadonlyMap<YearCellRow, readonly string[]> } {
  const pieces: Contribution[] = [];
  const started = new Map<YearCellRow, string[]>();
  const addStarted = (row: YearCellRow, gameId: string): void => {
    const list = started.get(row);
    if (list === undefined) started.set(row, [gameId]);
    else list.push(gameId);
  };

  // Hours and trophies per year — the very attribution the table sums.
  const { attributions } = attributeHours(rows, playYears);
  for (const attribution of attributions) {
    pieces.push({
      gameId: attribution.gameId,
      row: attribution.year,
      dlcName: null,
      hoursTenths: attribution.hoursTenths,
      achievements: attribution.achievementsUnlocked,
    });
  }

  // `attributeHours` reports the unattributed remainder only as a library-wide
  // sum; the drill-down needs it per game. Same arithmetic: total − split.
  const splitTenths = new Map<string, number>();
  for (const row of playYears) {
    splitTenths.set(row.gameId, (splitTenths.get(row.gameId) ?? 0) + row.hoursTenths);
  }

  const collections = collectionIdsIn(rows);
  for (const row of rows) {
    const split = splitTenths.get(row.id);
    if (split !== undefined) {
      const remainder = (row.hoursTenths ?? 0) - split;
      if (remainder !== 0) {
        pieces.push({ gameId: row.id, row: 'unattributed', dlcName: null, hoursTenths: remainder, achievements: 0 });
      }
    }

    if (row.firstPlayedYear === null) {
      if (split !== undefined) continue; // placed by its split rows
      pieces.push({
        gameId: row.id,
        row: 'no-year',
        dlcName: null,
        hoursTenths: row.hoursTenths ?? 0,
        achievements: row.achievementsUnlocked ?? 0,
      });
      if (!collections.has(row.id)) addStarted('no-year', row.id);
      continue;
    }
    if (!collections.has(row.id)) addStarted(row.firstPlayedYear, row.id);
  }

  const gameIds = new Set(rows.map((row) => row.id));
  for (const pack of dlc) {
    if (!gameIds.has(pack.gameId)) continue;
    pieces.push({
      gameId: pack.gameId,
      row: pack.year,
      dlcName: pack.name,
      hoursTenths: pack.hoursTenths ?? 0,
      achievements: pack.achievementsUnlocked ?? 0,
    });
  }

  return { pieces, started };
}

/**
 * The games behind one cell, biggest contribution first (Started: by title).
 *
 * Played is defined only for a year — the table shows "—" for No year,
 * Unattributed and Total, because a game played in two years is genuinely in
 * both and the column does not add up. Asking for one of those returns `[]`.
 */
export function buildYearCell(
  rows: readonly GameStatRow[],
  playYears: readonly PlayYearRow[],
  dlc: readonly GameDlcRow[],
  row: YearCellRow,
  column: YearCellColumn,
): YearCellEntry[] {
  const byId = new Map(rows.map((game) => [game.id, game]));
  const { pieces, started } = contributions(rows, playYears, dlc);

  const describe = (gameId: string): Pick<YearCellEntry, 'gameId' | 'title' | 'platform' | 'coverUrl'> => {
    const game = byId.get(gameId)!;
    return { gameId, title: game.title, platform: game.platform, coverUrl: game.coverUrl };
  };

  if (column === 'started') {
    const ids =
      row === 'total'
        ? [...started.values()].flat()
        : row === 'unattributed'
          ? []
          : [...(started.get(row) ?? [])];
    return ids
      .map((gameId) => ({ ...describe(gameId), value: 1, lines: [], ofTotal: null }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  if (column === 'played' && typeof row !== 'number') return [];

  const inRow = pieces.filter((piece) => row === 'total' || piece.row === row);
  const measure = column === 'achievements' ? 'achievements' : 'hoursTenths';

  const grouped = new Map<string, Contribution[]>();
  for (const piece of inRow) {
    const list = grouped.get(piece.gameId);
    if (list === undefined) grouped.set(piece.gameId, [piece]);
    else list.push(piece);
  }

  const dlcByGame = groupDlcByGame(dlc);
  const entries: YearCellEntry[] = [];
  for (const [gameId, gamePieces] of grouped) {
    const value = gamePieces.reduce((sum, piece) => sum + piece[measure], 0);
    // Played lists a game that had HOURS in the year (`buildYearlyBreakdown`'s
    // own rule: some piece above zero); the others list any non-zero share.
    const included =
      column === 'played' ? gamePieces.some((piece) => piece.hoursTenths > 0) : value !== 0;
    if (!included) continue;

    // Merge the pieces by source: in the Total row one game has a base piece
    // per year it was played in, and the owner wants "base" once, not per year.
    const lineMap = new Map<string | null, number>();
    for (const piece of gamePieces) {
      if (piece[measure] === 0) continue;
      lineMap.set(piece.dlcName, (lineMap.get(piece.dlcName) ?? 0) + piece[measure]);
    }
    const lines = [...lineMap.entries()]
      .map(([dlcName, lineValue]) => ({ dlcName, value: lineValue }))
      .sort((a, b) => (a.dlcName === null ? -1 : b.dlcName === null ? 1 : 0));

    const game = byId.get(gameId)!;
    const totals = gameTotals(game, dlcByGame.get(gameId) ?? []);
    const lifetime = (measure === 'achievements' ? totals.achievementsUnlocked : totals.hoursTenths) ?? 0;

    entries.push({
      ...describe(gameId),
      value,
      lines,
      ofTotal: row === 'unattributed' || lifetime === value ? null : lifetime,
    });
  }

  return entries.sort((a, b) => b.value - a.value || a.title.localeCompare(b.title));
}
