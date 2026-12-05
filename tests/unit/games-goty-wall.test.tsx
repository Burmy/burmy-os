import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GotyYear } from '@/server/games/goty';

const setGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));
const clearGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));

vi.mock('@/features/games/goty-actions', () => ({
  setGameOfTheYearAction,
  clearGameOfTheYearAction,
}));

const { GotyWall } = await import('@/features/games/goty/goty-wall');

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
  it('shows an empty "pick" card for a year with no winner, marked in progress', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2026 (in progress)' });
    expect(within(card).getByRole('button', { name: 'Pick a game for 2026' })).toBeInTheDocument();
    expect(within(card).getByText('2 played')).toBeInTheDocument();
  });

  it('shows a winner with its platform, hours that year and rating', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2025' });
    expect(within(card).getByText('Elden Ring')).toBeInTheDocument();
    expect(within(card).getByText('PS5 · 120.4h in 2025 · 5★')).toBeInTheDocument();
  });

  it('keeps a stale winner and asks to change it', () => {
    render(<GotyWall years={years} />);

    const card = screen.getByRole('article', { name: '2024' });
    expect(within(card).getByText('Hades')).toBeInTheDocument();
    expect(within(card).getByText(/No longer played in 2024/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('picks from that year’s games, greying out one that already won another year', async () => {
    const user = userEvent.setup();
    render(<GotyWall years={years} />);

    await user.click(screen.getByRole('button', { name: 'Pick a game for 2026' }));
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
