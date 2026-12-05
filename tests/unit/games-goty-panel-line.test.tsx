import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GotyYear } from '@/server/games/goty';

const setGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));
const clearGameOfTheYearAction = vi.fn(async () => ({ ok: true as const }));
const getGotyYearAction = vi.fn(async (): Promise<GotyYear | null> => year2025);

vi.mock('@/features/games/goty-actions', () => ({
  setGameOfTheYearAction,
  clearGameOfTheYearAction,
  getGotyYearAction,
}));

const { GotyPanelLine } = await import('@/features/games/goty/goty-panel-line');

const year2025: GotyYear = {
  year: 2025,
  inProgress: false,
  winner: { gameId: 'e', title: 'Elden Ring', platform: 'ps5', coverUrl: null, rating: 5, hoursTenths: 900 },
  stale: false,
  candidates: [
    { gameId: 'e', title: 'Elden Ring', platform: 'ps5', coverUrl: null, hoursTenths: 900, wonYear: null },
    { gameId: 'a', title: 'Astro Bot', platform: 'ps5', coverUrl: null, hoursTenths: 200, wonYear: null },
  ],
};

beforeEach(() => {
  setGameOfTheYearAction.mockClear();
  clearGameOfTheYearAction.mockClear();
  getGotyYearAction.mockClear();
});

describe('GotyPanelLine', () => {
  it('names the year and only warns when the pick is stale', () => {
    const { rerender } = render(<GotyPanelLine goty={{ year: 2025, stale: false }} onChanged={vi.fn()} />);
    expect(screen.getByRole('link', { name: 'Game of the Year 2025' })).toHaveAttribute('href', '/games/goty');
    expect(screen.queryByText('No longer played in 2025')).toBeNull();

    rerender(<GotyPanelLine goty={{ year: 2025, stale: true }} onChanged={vi.fn()} />);
    expect(screen.getByText('No longer played in 2025')).toBeInTheDocument();
  });

  it('Change loads that year’s games and swaps the winner', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(<GotyPanelLine goty={{ year: 2025, stale: false }} onChanged={onChanged} />);

    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(getGotyYearAction).toHaveBeenCalledWith(2025);
    const dialog = await screen.findByRole('dialog', { name: 'Game of the Year 2025' });
    await user.click(within(dialog).getByRole('button', { name: 'Astro Bot — PS5 · 20h in 2025' }));

    expect(setGameOfTheYearAction).toHaveBeenCalledWith(2025, 'a');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('Remove clears the year and tells the panel to refresh', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(<GotyPanelLine goty={{ year: 2025, stale: false }} onChanged={onChanged} />);

    await user.click(screen.getByRole('button', { name: 'Remove' }));

    expect(clearGameOfTheYearAction).toHaveBeenCalledWith(2025);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });
});
