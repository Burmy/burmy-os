'use client';

import Image from 'next/image';
import { Gamepad2 } from 'lucide-react';
import { useContext, useState } from 'react';

import { FoilCard } from '@/components/games/foil-card';
import { cn } from '@/lib/utils';
import type { GotyYear } from '@/server/games/goty';
import { GamePanelContext } from '../panel/game-panel-context';
import { GotyPicker } from './goty-picker';

/**
 * The Game of the Year wall — one trading card per year played, newest first.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE CARD, AND NOTHING ELSE (owner, 2026-12-04).
 *
 * Like the library gallery, a card is the cover art with no title, platform
 * or hours anywhere — "just the card". What makes it a Game of the Year card
 * is its material: the library's tilt-and-glare `FoilCard` in a GOLD foil of
 * its own, a thin gold edge, and a gold stamp with the year. The stamp is the
 * one piece of text, because a wall of twelve covers is unreadable without
 * knowing which year each one is. The title lives in `aria-label` and the
 * native `title` tooltip, as on the library card.
 *
 * - A winner's card opens the game panel. Changing or removing the pick
 *   happens THERE (the panel's Game of the Year line), so the card carries no
 *   menu.
 * - A year with no winner is a FACE-DOWN card back. Clicking it opens the
 *   picker, and the winner turns over into place once — only right after a
 *   pick, never on page load.
 * - A stale pick (no hours in its year any more) keeps its card and wears a
 *   small amber "!", explained on hover and in the panel.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function GotyWall({ years }: { readonly years: readonly GotyYear[] }): React.ReactElement {
  // Held as the YEAR, not the `GotyYear` object: after a pick the page
  // re-renders with fresh data, and the picker must read that, not a copy.
  const [pickingYear, setPickingYear] = useState<number | null>(null);
  const [revealYear, setRevealYear] = useState<number | null>(null);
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
      {/* Bigger than the library's covers — this page is the trophy shelf.
          Columns come from the CONTAINER's width, so the wall still fits when
          the game panel takes a third of the screen. */}
      <ol className="grid grid-cols-2 gap-5 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-8">
        {years.map((entry) => (
          <li key={entry.year}>
            {entry.winner === null ? (
              <CardBack entry={entry} onPick={() => setPickingYear(entry.year)} />
            ) : (
              <WinnerCard entry={entry} reveal={revealYear === entry.year} />
            )}
          </li>
        ))}
      </ol>
      <GotyPicker
        entry={picking}
        onOpenChange={(open) => {
          if (!open) setPickingYear(null);
        }}
        onPicked={(year) => setRevealYear(year)}
      />
    </>
  );
}

const CARD_BUTTON =
  'relative block aspect-3/4 w-full rounded-md text-left focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none';

function yearLabel(entry: GotyYear): string {
  return `${String(entry.year)}${entry.inProgress ? ' (so far)' : ''}`;
}

function WinnerCard({
  entry,
  reveal,
}: {
  readonly entry: GotyYear;
  /** This card was just picked — turn it over once. */
  readonly reveal: boolean;
}): React.ReactElement {
  // Read directly rather than through `useGamePanel()`, which throws outside a
  // provider — the wall renders in tests with no panel.
  const panel = useContext(GamePanelContext);
  const winner = entry.winner!;
  const staleNote = `No longer played in ${String(entry.year)}`;

  return (
    <article aria-label={yearLabel(entry)} className={cn(reveal && 'goty-reveal')}>
      <button
        type="button"
        onClick={() => panel?.openGame({ id: winner.gameId })}
        aria-label={`Game of the Year ${yearLabel(entry)}: ${winner.title}${entry.stale ? ` — ${staleNote}` : ''}`}
        title={winner.title}
        className={CARD_BUTTON}
      >
        <FoilCard tone="goty">
          <span className="bg-muted absolute inset-0 block">
            {winner.coverUrl === null ? (
              <span className="flex h-full flex-col items-center justify-center gap-1.5" aria-hidden>
                <span className="text-muted-foreground/40 text-5xl font-semibold">
                  {winner.title.trim().charAt(0).toUpperCase()}
                </span>
                <Gamepad2 className="text-muted-foreground/25 size-5" />
              </span>
            ) : (
              <Image
                src={winner.coverUrl}
                alt=""
                fill
                sizes="(max-width: 640px) 50vw, (max-width: 1536px) 22vw, 320px"
                draggable={false}
                className="object-cover"
              />
            )}
          </span>
          <span aria-hidden className="goty-frame" />
          <Stamp entry={entry} />
          {entry.stale ? (
            <span
              title={staleNote}
              className="absolute top-2.5 right-2.5 z-20 flex size-6 items-center justify-center rounded-full bg-amber-500 text-sm font-bold text-black shadow-md"
            >
              !
            </span>
          ) : null}
        </FoilCard>
      </button>
    </article>
  );
}

function CardBack({
  entry,
  onPick,
}: {
  readonly entry: GotyYear;
  readonly onPick: () => void;
}): React.ReactElement {
  return (
    <article aria-label={yearLabel(entry)}>
      <button
        type="button"
        onClick={onPick}
        aria-label={`Pick your Game of the Year for ${String(entry.year)}`}
        className={cn(CARD_BUTTON, 'group')}
      >
        <FoilCard tone={null}>
          <span className="goty-back absolute inset-0 flex flex-col items-center justify-center gap-3">
            <span
              aria-hidden
              className="font-display flex size-16 items-center justify-center rounded-full border-2 border-amber-300/50 text-3xl font-semibold text-amber-200/80"
            >
              B
            </span>
            <span className="text-xs font-medium tracking-wide text-white/45 transition-colors group-hover:text-white/85">
              Pick a game
            </span>
          </span>
          <span aria-hidden className="goty-frame opacity-50" />
          <Stamp entry={entry} />
        </FoilCard>
      </button>
    </article>
  );
}

/** The gold year plate at the foot of every card, front or back. */
function Stamp({ entry }: { readonly entry: GotyYear }): React.ReactElement {
  return (
    <span aria-hidden className="absolute inset-x-0 bottom-0 z-20 flex justify-center p-3">
      <span className="rounded-md bg-black/75 px-2.5 py-1 shadow-md">
        <span className="bg-linear-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-[0.6875rem] font-semibold tracking-[0.14em] whitespace-nowrap text-transparent uppercase">
          GOTY {entry.year}
          {entry.inProgress ? ' · so far' : ''}
        </span>
      </span>
    </span>
  );
}
