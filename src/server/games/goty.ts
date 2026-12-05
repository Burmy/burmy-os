/**
 * Game of the Year — which years get a card, which games may win each one,
 * and whether a pick still qualifies (2026-12-04).
 *
 * Pure: no React, no Next, no database. The pick itself is the owner's
 * choice and lives in `game_of_the_year`; everything else here is derived.
 *
 * WHO MAY WIN A YEAR is exactly the year table's Played list for that year —
 * `buildYearCell(…, year, 'played')`, the same list the drill-down shows — so
 * the picker and the Stats page can never disagree about what was played.
 * Its hours are that year's share (base split + that year's DLC), which is
 * also what the winner's card prints.
 *
 * A pick that STOPS qualifying — the owner edited the game's year split — is
 * kept and flagged `stale`, never dropped: nothing the owner chose disappears
 * without them seeing it (owner, 2026-12-04).
 */

import type { GameDlcRow } from './dlc';
import type { PlayYearRow } from './play-years';
import { type GameStatRow, buildYearlyBreakdown } from './stats';
import { buildYearCell } from './year-cells';

/** One stored pick. */
export interface GotyPick {
  readonly year: number;
  readonly gameId: string;
}

/** A game the owner could pick for a year. */
export interface GotyCandidate {
  readonly gameId: string;
  readonly title: string;
  readonly platform: GameStatRow['platform'];
  readonly coverUrl: string | null;
  /** Tenths of an hour played in THIS year. */
  readonly hoursTenths: number;
  /**
   * The year this game already won, when it is not this one. A game wins at
   * most one year (owner: "once only"), so the picker shows it greyed out.
   */
  readonly wonYear: number | null;
}

export interface GotyWinner {
  readonly gameId: string;
  readonly title: string;
  readonly platform: GameStatRow['platform'];
  readonly coverUrl: string | null;
  readonly rating: number | null;
  /** Hours played in the winning year; null when the pick is stale. */
  readonly hoursTenths: number | null;
}

export interface GotyYear {
  readonly year: number;
  /** The current calendar year — still filling up, so the card says so. */
  readonly inProgress: boolean;
  readonly winner: GotyWinner | null;
  /** The winner is no longer in this year's Played list. */
  readonly stale: boolean;
  /** This year's Played list, most hours first. */
  readonly candidates: readonly GotyCandidate[];
}

/**
 * Every year with at least one game played, newest first — plus any year that
 * holds a pick but no longer has anything played, so a stale pick still has
 * a card to be flagged on.
 */
export function buildGotyYears(
  rows: readonly GameStatRow[],
  playYears: readonly PlayYearRow[],
  dlc: readonly GameDlcRow[],
  picks: readonly GotyPick[],
  currentYear: number,
): GotyYear[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  // A pick whose game is gone (deleted — the FK cascades, so this is only a
  // race) has nothing to show and is ignored.
  const livePicks = picks.filter((pick) => byId.has(pick.gameId));
  const wonYearOf = new Map(livePicks.map((pick) => [pick.gameId, pick.year]));
  const pickOf = new Map(livePicks.map((pick) => [pick.year, pick.gameId]));

  const playedYears = buildYearlyBreakdown(rows, playYears, dlc)
    .rows.filter((row) => row.playedCount > 0)
    .map((row) => row.year);
  const years = [...new Set([...playedYears, ...livePicks.map((pick) => pick.year)])].sort(
    (a, b) => b - a,
  );

  return years.map((year) => {
    const candidates: GotyCandidate[] = buildYearCell(rows, playYears, dlc, year, 'played').map(
      (entry) => {
        const won = wonYearOf.get(entry.gameId);
        return {
          gameId: entry.gameId,
          title: entry.title,
          platform: entry.platform,
          coverUrl: entry.coverUrl,
          hoursTenths: entry.value,
          wonYear: won === undefined || won === year ? null : won,
        };
      },
    );

    const pickedId = pickOf.get(year);
    const game = pickedId === undefined ? undefined : byId.get(pickedId);
    const asCandidate = candidates.find((candidate) => candidate.gameId === pickedId);
    const winner: GotyWinner | null =
      game === undefined
        ? null
        : {
            gameId: game.id,
            title: game.title,
            platform: game.platform,
            coverUrl: game.coverUrl,
            rating: game.rating,
            hoursTenths: asCandidate?.hoursTenths ?? null,
          };

    return {
      year,
      inProgress: year === currentYear,
      winner,
      stale: winner !== null && asCandidate === undefined,
      candidates,
    };
  });
}

/** Why a game may not be picked for a year, or `null` when it may. */
export function gotyRefusal(
  rows: readonly GameStatRow[],
  playYears: readonly PlayYearRow[],
  dlc: readonly GameDlcRow[],
  year: number,
  gameId: string,
): string | null {
  const played = buildYearCell(rows, playYears, dlc, year, 'played');
  if (!played.some((entry) => entry.gameId === gameId)) {
    return `That game has no hours in ${String(year)}.`;
  }
  return null;
}
