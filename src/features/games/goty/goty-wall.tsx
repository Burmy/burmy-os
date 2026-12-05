'use client';

import Image from 'next/image';
import { AlertTriangle, Award, Gamepad2, MoreHorizontal, Plus } from 'lucide-react';
import { useContext, useState } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast';
import { formatHours, hours } from '@/server/games/hours';
import type { GotyWinner, GotyYear } from '@/server/games/goty';
import { PLATFORM_LABELS } from '@/server/games/taxonomy';
import { GamePanelContext } from '../panel/game-panel-context';
import { clearGameOfTheYearAction } from '../goty-actions';
import { GotyPicker } from './goty-picker';

/**
 * The Game of the Year wall — one card per year played, newest first
 * (owner, 2026-12-04).
 *
 * A winner's card is its cover, the year over it, and three facts under it:
 * title, platform, and the hours played THAT year with the owner's rating.
 * The cover opens the game panel; the ⋯ menu changes or removes the pick. A
 * year with no winner is an empty card that opens the picker.
 *
 * A stale pick — the winner no longer has hours in its year, because the
 * owner edited its split — stays on its card with a warning and a Change
 * button. It is never removed for them.
 */
export function GotyWall({ years }: { readonly years: readonly GotyYear[] }): React.ReactElement {
  // Held as the YEAR, not the `GotyYear` object: after a pick the page
  // re-renders with fresh data, and the picker must read that, not a copy.
  const [pickingYear, setPickingYear] = useState<number | null>(null);
  const picking = years.find((entry) => entry.year === pickingYear) ?? null;

  if (years.length === 0) {
    return (
      <p className="text-muted-foreground py-16 text-center text-sm">
        No years with games played yet. Log some hours on a game and its year shows up here.
      </p>
    );
  }

  return (
    <>
      {/* Columns from the CONTAINER's width, not the viewport's: with the game
          panel open beside the wall, viewport breakpoints kept six columns in
          two-thirds of the space and the year labels ran into each other. */}
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-6 gap-y-10">
        {years.map((entry) => (
          <li key={entry.year}>
            <YearCard entry={entry} onPick={() => setPickingYear(entry.year)} />
          </li>
        ))}
      </ol>
      <GotyPicker
        entry={picking}
        onOpenChange={(open) => {
          if (!open) setPickingYear(null);
        }}
      />
    </>
  );
}

function YearCard({
  entry,
  onPick,
}: {
  readonly entry: GotyYear;
  readonly onPick: () => void;
}): React.ReactElement {
  const { year, winner } = entry;
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    setRemoving(true);
    try {
      const result = await clearGameOfTheYearAction(year);
      if (result.ok) toast.success(`Removed your Game of the Year for ${String(year)}`);
      else toast.error(result.error);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <article aria-label={`${String(year)}${entry.inProgress ? ' (in progress)' : ''}`}>
      <header className="mb-2 flex h-8 items-center gap-2">
        <h2 className="font-display tabular text-2xl leading-none font-semibold">{year}</h2>
        {entry.inProgress ? (
          <span className="text-muted-foreground truncate text-xs whitespace-nowrap">in progress</span>
        ) : null}
        {winner === null ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Options for ${String(year)}`}
              disabled={removing}
              className="text-muted-foreground hover:text-foreground hover:bg-muted ml-auto rounded-md p-1 transition-colors"
            >
              <MoreHorizontal className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onPick}>Change game</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void remove()}>Remove</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {winner === null ? (
        <button
          type="button"
          onClick={onPick}
          className="border-border hover:border-foreground/40 hover:bg-muted/40 text-muted-foreground hover:text-foreground flex aspect-3/4 w-full flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed transition-colors focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
          aria-label={`Pick a game for ${String(year)}`}
        >
          <Plus className="size-6" aria-hidden />
          <span className="text-sm font-medium">Pick a game</span>
          <span className="text-xs">
            {entry.candidates.length} played
          </span>
        </button>
      ) : (
        <WinnerCard entry={entry} winner={winner} onPick={onPick} />
      )}
    </article>
  );
}

function WinnerCard({
  entry,
  winner,
  onPick,
}: {
  readonly entry: GotyYear;
  readonly winner: GotyWinner;
  readonly onPick: () => void;
}): React.ReactElement {
  // Read directly rather than through `useGamePanel()`, which throws outside a
  // provider — the wall renders in tests with no panel.
  const panel = useContext(GamePanelContext);
  const facts = [
    PLATFORM_LABELS[winner.platform],
    winner.hoursTenths === null ? null : `${formatHours(hours(winner.hoursTenths))} in ${String(entry.year)}`,
    winner.rating === null ? null : `${String(winner.rating)}★`,
  ].filter((fact) => fact !== null);

  const cover = (
    <span className="bg-muted relative block aspect-3/4 w-full overflow-hidden rounded-md">
      {winner.coverUrl === null ? (
        <span className="flex h-full flex-col items-center justify-center gap-1.5" aria-hidden>
          <span className="text-muted-foreground/40 text-4xl font-semibold">
            {winner.title.trim().charAt(0).toUpperCase()}
          </span>
          <Gamepad2 className="text-muted-foreground/25 size-4" />
        </span>
      ) : (
        <Image
          src={winner.coverUrl}
          alt=""
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1536px) 25vw, 260px"
          className="object-cover"
        />
      )}
      <span
        aria-hidden
        className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[0.6875rem] font-medium tracking-wide text-white uppercase"
      >
        <Award className="size-3" aria-hidden />
        GOTY
      </span>
    </span>
  );

  return (
    <div>
      {panel === null ? (
        cover
      ) : (
        <button
          type="button"
          onClick={() => panel.openGame({ id: winner.gameId })}
          aria-label={`${winner.title} — open game`}
          className="block w-full rounded-md transition-transform hover:-translate-y-0.5 focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          {cover}
        </button>
      )}
      <p className="mt-2 truncate text-sm font-medium" title={winner.title}>
        {winner.title}
      </p>
      <p className="text-muted-foreground tabular truncate text-xs">{facts.join(' · ')}</p>
      {entry.stale ? (
        <p className="mt-1.5 flex items-start gap-1 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            No longer played in {entry.year}.{' '}
            <button type="button" onClick={onPick} className="font-medium underline underline-offset-2">
              Change
            </button>
          </span>
        </p>
      ) : null}
    </div>
  );
}
