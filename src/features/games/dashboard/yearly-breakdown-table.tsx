'use client';

import Image from 'next/image';
import { useContext, useState } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { GameDlcRow } from '@/server/games/dlc';
import { formatHours, hours } from '@/server/games/hours';
import type { PlayYearRow } from '@/server/games/play-years';
import type { GameStatRow, NoYearTotals, YearlyBreakdownRow } from '@/server/games/stats';
import { PLATFORM_LABELS } from '@/server/games/taxonomy';
import {
  type YearCellColumn,
  type YearCellEntry,
  type YearCellRow,
  buildYearCell,
} from '@/server/games/year-cells';
import { GamePanelContext } from '../panel/game-panel-context';

const COLUMN_LABELS: Record<YearCellColumn, string> = {
  started: 'Started',
  played: 'Played',
  hours: 'Hours',
  achievements: 'Achievements',
};

/** Hours with a sign — the Unattributed line can be negative when a split overshoots. */
function signedHours(tenths: number): string {
  return `${tenths < 0 ? '−' : ''}${formatHours(hours(Math.abs(tenths)))}`;
}

function rowLabel(row: YearCellRow): string {
  if (row === 'no-year') return 'No year';
  if (row === 'unattributed') return 'Unattributed';
  if (row === 'total') return 'All years';
  return String(row);
}

interface OpenCell {
  readonly row: YearCellRow;
  readonly column: YearCellColumn;
  /** The figure the cell showed, as text — the dialog's footer repeats it. */
  readonly shown: string;
}

/**
 * The direct replacement for the spreadsheet's hand-maintained Year →
 * Games/Hours/Trophies table. Computed from the library on every render, so it
 * cannot drift the way the original did.
 *
 * Every number opens the games behind it (owner, 2026-12-04), Finance's grid
 * drill-down for this table. The list is computed in the browser from the
 * rows the page already holds — `buildYearCell`, which reads the same
 * attribution the table sums — so opening a cell costs no request.
 */
export function YearlyBreakdownTable({
  rows,
  unattributedTenths,
  noYear,
  currentYear,
  games,
  playYears,
  dlc,
}: {
  readonly rows: readonly YearlyBreakdownRow[];
  readonly unattributedTenths: number;
  readonly noYear: NoYearTotals;
  readonly currentYear: number;
  /** The library, play-year splits and DLC the table was built from — what the drill-down lists. */
  readonly games: readonly GameStatRow[];
  readonly playYears: readonly PlayYearRow[];
  readonly dlc: readonly GameDlcRow[];
}): React.ReactElement {
  const [open, setOpen] = useState<OpenCell | null>(null);
  // Read directly rather than through `useGamePanel()`, which throws outside a
  // provider: the table renders in tests with no panel, and then a game in the
  // list is plain text instead of a button.
  const panel = useContext(GamePanelContext);

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground py-8 text-center text-sm">No years to compare yet.</p>
    );
  }

  // The Total INCLUDES the no-year games and the unattributed remainder, so
  // it equals the cards above the table (Games, Hours played, Trophies
  // earned) and the rows above it add up to it.
  const totals = rows.reduce(
    (sum, row) => ({
      startedCount: sum.startedCount + row.startedCount,
      hoursTenths: sum.hoursTenths + row.hoursTenths,
      achievements: sum.achievements + row.achievements,
    }),
    {
      startedCount: noYear.games,
      hoursTenths: noYear.hoursTenths + unattributedTenths,
      achievements: noYear.achievements,
    },
  );

  const cell = (row: YearCellRow, column: YearCellColumn, shown: string): React.ReactElement => (
    <button
      type="button"
      className="text-foreground tabular underline-offset-2 hover:underline focus-visible:underline"
      aria-label={`${COLUMN_LABELS[column]}, ${rowLabel(row)}: ${shown}. Show the games`}
      onClick={() => setOpen({ row, column, shown })}
    >
      {shown}
    </button>
  );

  const entries = open === null ? [] : buildYearCell(games, playYears, dlc, open.row, open.column);
  // The Hours column takes the table's spare width (owner, 2026-12-04: "a lot
  // of white space in between") and spends it on a bar per row, scaled to the
  // biggest year. The other columns are fixed and narrow.
  const maxTenths = Math.max(1, noYear.hoursTenths, ...rows.map((row) => row.hoursTenths));
  const hoursCell = (row: YearCellRow, tenths: number, faded = false): React.ReactElement => (
    <span className="flex items-center justify-end gap-4">
      <HoursBar tenths={tenths} max={maxTenths} faded={faded} />
      <span className="w-20 shrink-0">{cell(row, 'hours', formatHours(hours(tenths)))}</span>
    </span>
  );

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-40">Year</TableHead>
            <TableHead className="w-24 text-right" title="Games first played this year">
              Started
            </TableHead>
            <TableHead
              className="w-24 text-right"
              title="Games with hours recorded in this year, including ones started earlier"
            >
              Played
            </TableHead>
            <TableHead className="min-w-56 text-right">Hours</TableHead>
            <TableHead className="w-36 text-right">Achievements</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.year}>
              <TableCell className={cn('font-medium', row.year === currentYear && 'text-foreground')}>
                {row.year}
                {row.year === currentYear ? (
                  <span className="text-muted-foreground ml-2 text-xs">in progress</span>
                ) : null}
              </TableCell>
              <TableCell className="tabular text-right">
                {cell(row.year, 'started', String(row.startedCount))}
              </TableCell>
              <TableCell className="tabular text-right">
                {cell(row.year, 'played', String(row.playedCount))}
              </TableCell>
              <TableCell className="tabular text-right">
                {hoursCell(row.year, row.hoursTenths, row.year === currentYear)}
              </TableCell>
              <TableCell className="tabular text-right">
                {cell(row.year, 'achievements', String(row.achievements))}
              </TableCell>
            </TableRow>
          ))}
          {noYear.games === 0 ? null : (
            <TableRow className="text-muted-foreground">
              <TableCell
                className="text-sm italic"
                title="Games with no first-played year. Set one in the panel to place them in a year."
              >
                No year
              </TableCell>
              <TableCell className="tabular text-right">
                {cell('no-year', 'started', String(noYear.games))}
              </TableCell>
              <TableCell className="tabular text-right">—</TableCell>
              <TableCell className="tabular text-right">
                {hoursCell('no-year', noYear.hoursTenths)}
              </TableCell>
              <TableCell className="tabular text-right">
                {cell('no-year', 'achievements', String(noYear.achievements))}
              </TableCell>
            </TableRow>
          )}
          {unattributedTenths === 0 ? null : (
            <TableRow className="text-muted-foreground">
              <TableCell
                className="text-sm italic"
                title="Hours recorded on a game whose year-by-year split does not add up to its total"
              >
                Unattributed
              </TableCell>
              <TableCell className="tabular text-right">—</TableCell>
              <TableCell className="tabular text-right">—</TableCell>
              <TableCell className="tabular text-right">
                <span className="inline-block w-20">{cell('unattributed', 'hours', signedHours(unattributedTenths))}</span>
              </TableCell>
              <TableCell className="tabular text-right">—</TableCell>
            </TableRow>
          )}
          <TableRow className="bg-muted/40 border-t-2 font-semibold">
            <TableCell>Total</TableCell>
            <TableCell className="tabular text-right">
              {cell('total', 'started', String(totals.startedCount))}
            </TableCell>
            <TableCell className="tabular text-right">—</TableCell>
            <TableCell className="tabular text-right">
              <span className="inline-block w-20">{cell('total', 'hours', formatHours(hours(totals.hoursTenths)))}</span>
            </TableCell>
            <TableCell className="tabular text-right">
              {cell('total', 'achievements', String(totals.achievements))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <Dialog open={open !== null} onOpenChange={(next) => (next ? null : setOpen(null))}>
        {/* `sm:max-w-xl`, prefixed — see the Finance grid's dialog for why an
            unprefixed max-width loses to DialogContent's own `sm:max-w-lg`. */}
        <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-xl">
          {open === null ? null : (
            <>
              <DialogHeader>
                <DialogTitle>
                  {rowLabel(open.row)} — {COLUMN_LABELS[open.column]}
                </DialogTitle>
                <DialogDescription>{describeCell(open, entries.length)}</DialogDescription>
              </DialogHeader>

              {entries.length === 0 ? (
                <p className="text-muted-foreground py-8 text-center text-sm">No games.</p>
              ) : (
                // `min-h-0`: the vertical twin of the app's `min-w-0` rule — without
                // it this list refuses to shrink and the dialog outgrows the screen.
                <ol className="-mx-2 min-h-0 flex-1 space-y-1 overflow-y-auto">
                  {entries.map((entry) => (
                    <li key={entry.gameId}>
                      <EntryRow
                        entry={entry}
                        column={open.column}
                        onOpen={
                          panel === null
                            ? null
                            : () => {
                                // Close first: the panel is non-modal and sits
                                // under a modal dialog's overlay otherwise.
                                setOpen(null);
                                panel.openGame({ id: entry.gameId });
                              }
                        }
                      />
                    </li>
                  ))}
                </ol>
              )}

              <DialogFooter className="justify-between sm:justify-between">
                <span className="text-muted-foreground text-sm">
                  The same games the table counted — they add up to the number you clicked.
                </span>
                <span className="tabular font-medium">{open.shown}</span>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function describeCell(open: OpenCell, count: number): string {
  const games = `${count} game${count === 1 ? '' : 's'}`;
  switch (open.column) {
    case 'started':
      return open.row === 'no-year'
        ? `${games} with no first-played year.`
        : open.row === 'total'
          ? `${games} in the library, by the year each was first played.`
          : `${games} first played in ${open.row}.`;
    case 'played':
      return `${games} with hours in ${String(open.row)}, including ones started earlier. Each shows its hours that year.`;
    case 'hours':
      return open.row === 'unattributed'
        ? `${games} whose year-by-year split does not add up to its total hours. Each shows the difference.`
        : open.row === 'total'
          ? `${games}, each with its lifetime hours, DLC included.`
          : `${games}, each with the hours it added. A game split across years shows only this year's share.`;
    case 'achievements':
      return open.row === 'total'
        ? `${games}, each with every trophy earned, DLC included.`
        : `${games}, each with the trophies it added.`;
  }
}

function formatValue(column: YearCellColumn, value: number): string {
  return column === 'achievements' ? value.toLocaleString('en-US') : signedHours(value);
}

function EntryRow({
  entry,
  column,
  onOpen,
}: {
  readonly entry: YearCellEntry;
  readonly column: YearCellColumn;
  readonly onOpen: (() => void) | null;
}): React.ReactElement {
  const showLines = entry.lines.length > 1 || entry.lines.some((line) => line.dlcName !== null);

  // Spans throughout, never div/p/ul: this body sits inside a <button>, which
  // may only contain phrasing content.
  const body = (
    <>
      <span className="bg-muted relative block h-12 w-9 shrink-0 overflow-hidden rounded">
        {entry.coverUrl === null ? (
          <span
            className="text-muted-foreground flex h-full items-center justify-center text-xs font-semibold"
            aria-hidden
          >
            {entry.title.charAt(0).toUpperCase()}
          </span>
        ) : (
          <Image src={entry.coverUrl} alt="" fill sizes="36px" className="object-cover" />
        )}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{entry.title}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {PLATFORM_LABELS[entry.platform]}
          {entry.ofTotal === null ? null : <> · of {formatValue(column, entry.ofTotal)} total</>}
        </span>
        {showLines && column !== 'started'
          ? entry.lines.map((line) => (
              <span
                key={line.dlcName ?? '__base__'}
                className="text-muted-foreground mt-0.5 flex gap-2 text-xs"
              >
                <span className="truncate">{line.dlcName === null ? 'Base game' : `DLC: ${line.dlcName}`}</span>
                <span className="tabular ml-auto shrink-0">{formatValue(column, line.value)}</span>
              </span>
            ))
          : null}
      </span>
      {column === 'started' ? null : (
        <span className="tabular shrink-0 self-start pt-0.5 text-sm font-medium">
          {formatValue(column, entry.value)}
        </span>
      )}
    </>
  );

  const shape = 'flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left';
  return onOpen === null ? (
    <div className={shape}>{body}</div>
  ) : (
    <button type="button" className={cn(shape, 'hover:bg-muted/60 focus-visible:bg-muted/60')} onClick={onOpen}>
      {body}
    </button>
  );
}

/**
 * A row's hours as a share of the biggest row — decoration beside the number,
 * never instead of it, so it is hidden from assistive tech. The year in
 * progress is faded, as on the Hours chart above.
 */
function HoursBar({
  tenths,
  max,
  faded,
}: {
  readonly tenths: number;
  readonly max: number;
  readonly faded: boolean;
}): React.ReactElement {
  const percent = Math.max(0, Math.min(100, (tenths / max) * 100));
  return (
    <span aria-hidden="true" className="bg-muted/60 block h-1.5 min-w-16 flex-1 overflow-hidden rounded-full">
      <span
        className={cn('block h-full rounded-full', faded && 'opacity-45')}
        style={{ width: `${String(percent)}%`, backgroundColor: 'var(--color-chart-cat-1)' }}
      />
    </span>
  );
}
