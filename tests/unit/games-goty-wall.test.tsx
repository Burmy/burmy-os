import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GotyYear } from '@/server/games/goty';

const setGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));
const clearGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));
const getGotyYearAction = vi.fn(async () => null);

vi.mock('@/features/games/goty-actions', () => ({
  setGameOfTheYearAction,
  clearGameOfTheYearAction,
  getGotyYearAction,
}));

const { GotyWall } = await import('@/features/games/goty/goty-wall');
const { GamePanelContext } = await import('@/features/games/panel/game-panel-context');

const candidate = (gameId: string, title: string, hoursTenths: number, wonYear: number | null = null) => ({
  gameId,
  title,
  platform: 'ps5' as const,
  coverUrl: null,
  hoursTenths,
  wonYear,
});

const years: GotyYear[] = [
  {
    year: 2026,
    inProgress: true,
    winner: null,
    stale: false,
    candidates: [candidate('a', 'Astro Bot', 300), candidate('e', 'Elden Ring', 120, 2025)],
  },
  {
    year: 2025,
    inProgress: false,
    winner: {
      gameId: 'e',
      title: 'Elden Ring',
      platform: 'ps5',
      coverUrl: null,
      rating: 5,
      hoursTenths: 1204,
    },
    stale: false,
    candidates: [candidate('e', 'Elden Ring', 1204)],
  },
  {
    year: 2024,
    inProgress: false,
    winner: {
      gameId: 'h',
      title: 'Hades',
      platform: 'steam',
      coverUrl: null,
      rating: null,
      hoursTenths: null,
    },
    stale: true,
    candidates: [candidate('c', 'Celeste', 90)],
  },
];

beforeEach(() => {
  setGameOfTheYearAction.mockClear();
  clearGameOfTheYearAction.mockClear();
});

describe('GotyWall', () => {
  it('shows a face-down card back for a year with no winner, stamped "so far" for this year', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2026 (so far)' });
    expect(within(card).getByRole('button', { name: 'Pick your Game of the Year for 2026' })).toBeInTheDocument();
    expect(within(card).getByText('GOTY 2026 · so far')).toBeInTheDocument();
  });

  it('shows a winner as the card alone — the title only in its accessible name and tooltip', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2025' });
    const button = within(card).getByRole('button', { name: 'Game of the Year 2025: Elden Ring' });
    expect(button).toHaveAttribute('title', 'Elden Ring');
    expect(within(card).queryByText('Elden Ring')).toBeNull();
    expect(within(card).queryByText(/120.4h/)).toBeNull();
    expect(within(card).getByText('GOTY 2025')).toBeInTheDocument();
  });

  it('opens the game panel from a winner', async () => {
    const user = userEvent.setup();
    const openGame = vi.fn();
    render(
      <GamePanelContext.Provider value={{ activeId: null, openGame, close: vi.fn() }}>
        <GotyWall years={years} />
      </GamePanelContext.Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Game of the Year 2025: Elden Ring' }));
    expect(openGame).toHaveBeenCalledWith({ id: 'e' });
  });

  it('keeps a stale winner and marks it', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2024' });
    expect(
      within(card).getByRole('button', { name: 'Game of the Year 2024: Hades — No longer played in 2024' }),
    ).toBeInTheDocument();
    expect(within(card).getByTitle('No longer played in 2024')).toBeInTheDocument();
  });

  it('picks from that year’s games, greying out one that already won another year', async () => {
    const user = userEvent.setup();
    render(<GotyWall years={years} />);

    await user.click(screen.getByRole('button', { name: 'Pick your Game of the Year for 2026' }));
    const dialog = await screen.findByRole('dialog', { name: 'Game of the Year 2026' });

    expect(within(dialog).getByRole('button', { name: 'Elden Ring — Game of the Year 2025' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Astro Bot — PS5 · 30h in 2026' }));

    expect(setGameOfTheYearAction).toHaveBeenCalledWith(2026, 'a');
  });

  it('says so when no year has a game played yet', () => {
    render(<GotyWall years={[]} />);
    expect(screen.getByText(/No years with games played yet/)).toBeInTheDocument();
  });
});
