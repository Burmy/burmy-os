import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { YearlyBreakdownTable } from '@/features/games/dashboard/yearly-breakdown-table';
import type { GameDlcRow } from '@/server/games/dlc';
import { type GameStatRow, type YearlyBreakdownRow, buildYearlyBreakdown } from '@/server/games/stats';

const rows: readonly YearlyBreakdownRow[] = [
  {
    year: 2026,
    startedCount: 13,
    playedCount: 15,
    hoursTenths: 3486,
    achievements: 384,
    hoursChangeTenths: -1833,
  },
  {
    year: 2025,
    startedCount: 10,
    playedCount: 12,
    hoursTenths: 5319,
    achievements: 441,
    hoursChangeTenths: null,
  },
];

function row(name: RegExp): HTMLElement {
  return screen.getByRole('row', { name });
}

/**
 * 2026-10-25: the Total row read 116 started against a Games card saying 167,
 * because 51 games with no first-played year were in no row at all. The
 * table now names them and the Total includes them.
 */
describe('YearlyBreakdownTable', () => {
  it('lists the games with no year as their own line and counts them in the Total', () => {
    render(
      <YearlyBreakdownTable
        rows={rows}
        unattributedTenths={0}
        noYear={{ games: 51, hoursTenths: 148, achievements: 21 }}
        currentYear={2026}
        games={[]}
        playYears={[]}
        dlc={[]}
      />,
    );
    const noYear = row(/^No year/);
    expect(within(noYear).getByText('51')).toBeInTheDocument();
    expect(within(noYear).getByText('14.8h')).toBeInTheDocument();
    expect(within(noYear).getByText('21')).toBeInTheDocument();

    const total = row(/^Total/);
    expect(within(total).getByText('74')).toBeInTheDocument(); // 13 + 10 + 51
    expect(within(total).getByText('895.3h')).toBeInTheDocument(); // 348.6 + 531.9 + 14.8
    expect(within(total).getByText('846')).toBeInTheDocument(); // 384 + 441 + 21
  });

  it('omits the No year line when every game has a year', () => {
    render(
      <YearlyBreakdownTable
        rows={rows}
        unattributedTenths={0}
        noYear={{ games: 0, hoursTenths: 0, achievements: 0 }}
        currentYear={2026}
        games={[]}
        playYears={[]}
        dlc={[]}
      />,
    );
    expect(screen.queryByText('No year')).not.toBeInTheDocument();
    expect(within(row(/^Total/)).getByText('23')).toBeInTheDocument();
  });

  // The Unattributed line sits above the Total, so the Total must include it
  // — otherwise the column does not add up and the Total disagrees with the
  // Hours played card whenever a split falls short.
  it('counts the unattributed remainder in the Total', () => {
    render(
      <YearlyBreakdownTable
        rows={rows}
        unattributedTenths={25}
        noYear={{ games: 0, hoursTenths: 0, achievements: 0 }}
        currentYear={2026}
        games={[]}
        playYears={[]}
        dlc={[]}
      />,
    );
    expect(within(row(/^Unattributed/)).getByText('2.5h')).toBeInTheDocument();
    expect(within(row(/^Total/)).getByText('883h')).toBeInTheDocument(); // 348.6 + 531.9 + 2.5
  });
});

describe('YearlyBreakdownTable drill-down', () => {
  const games: GameStatRow[] = [
    statRow({ id: 'a', title: 'Elden Ring', firstPlayedYear: 2025, hoursTenths: 1200, achievementsUnlocked: 30 }),
    statRow({ id: 'b', title: 'Hades', firstPlayedYear: 2025, hoursTenths: 300, achievementsUnlocked: 0 }),
  ];
  const dlc: GameDlcRow[] = [
    {
      id: 'd',
      gameId: 'a',
      name: 'Shadow of the Erdtree',
      year: 2025,
      hoursTenths: 400,
      priceCents: null,
      achievementsUnlocked: null,
      achievementsTotal: null,
    },
  ];
  const yearly = buildYearlyBreakdown(games, [], dlc);

  function renderTable(): void {
    render(
      <YearlyBreakdownTable
        rows={yearly.rows}
        unattributedTenths={yearly.unattributedTenths}
        noYear={yearly.noYear}
        currentYear={2026}
        games={games}
        playYears={[]}
        dlc={dlc}
      />,
    );
  }

  it('opens the games behind an Hours cell, biggest first, with DLC as its own line and the cell total', async () => {
    renderTable();
    await userEvent.click(screen.getByRole('button', { name: /^Hours, 2025: 190h/ }));
    const dialog = screen.getByRole('dialog', { name: '2025 — Hours' });
    const items = within(dialog).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Elden Ring'),
      expect.stringContaining('Hades'),
    ]);
    expect(within(items[0]!).getByText('160h')).toBeInTheDocument();
    expect(within(items[0]!).getByText('DLC: Shadow of the Erdtree')).toBeInTheDocument();
    expect(within(dialog).getByText('190h')).toBeInTheDocument();
  });

  it('lists only games with trophies in an Achievements cell', async () => {
    renderTable();
    await userEvent.click(screen.getByRole('button', { name: /^Achievements, 2025: 30/ }));
    const dialog = screen.getByRole('dialog', { name: '2025 — Achievements' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).getByText('Elden Ring')).toBeInTheDocument();
  });

  it('makes the Total row clickable too', async () => {
    renderTable();
    await userEvent.click(screen.getByRole('button', { name: /^Started, All years: 2/ }));
    const dialog = screen.getByRole('dialog', { name: 'All years — Started' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
  });
});

function statRow(overrides: Partial<GameStatRow> & { id: string }): GameStatRow {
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
