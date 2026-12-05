'use client';

import Image from 'next/image';
import { Gamepad2, Plus } from 'lucide-react';
import { useContext, useState } from 'react';

import { FoilCard } from '@/components/games/foil-card';
import type { GotyYear } from '@/server/games/goty';
import { GamePanelContext } from '../panel/game-panel-context';
import { GotyFace } from './goty-face';
import { GotyPicker } from './goty-picker';

/**
 * The Game of the Year wall — one trading card per year played, newest first.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE CARD, AND NOTHING ELSE (owner, 2026-12-04, second pass).
 *
 * Like the library gallery, a card is the cover art with no title, platform
 * or hours on it. What makes it a Game of the Year card is its material: the
 * library's tilt-and-glare `FoilCard` with a gold foil on hover, and a gold
 * card face (`GotyFace`): the cover set into a window, and "GOTY 2025"
 * engraved in a band along the bottom. The band is the one piece of text,
 * because a wall of covers is unreadable without knowing which year each one
 * is. The title lives in `aria-label` and the native `title` tooltip.
 *
 * - Bigger than the library's covers — always one column fewer than the
 *   library at the same width — because this page is the trophy shelf.
 * - A winner's card opens the game panel; changing or removing the pick
 *   happens there, so the card carries no menu.
 * - A year with no winner is a dashed slot of the same size with "Pick a
 *   game" and the year, unengraved, where the band would be. (A face-down card back was tried and dropped.)
 * - A stale pick (no hours in its year any more) keeps its card and wears a
 *   small amber "!", explained on hover and in the panel.
 * ─────────────────────────────────────────────────────────────────────────────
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
      {/* ONE COLUMN FEWER THAN THE LIBRARY at the same width, never fewer
          than two — so a card here is always bigger than a library cover.
          A fixed minimum (400px against the library's 350px) was tried and
          landed on the SAME count as the library at common widths. The
          breakpoints are where the library's `minmax(350px,1fr)` + 24px gap
          gains a column (n·350 + (n−1)·24: 4 at 1472px, 5 at 1846px, 6 at 2220px), measured on
          this container, not the viewport, so the game panel shrinks it too. */}
      <div className="@container">
        <ol className="grid grid-cols-2 gap-6 sm:gap-8 @min-[1472px]:grid-cols-3 @min-[1846px]:grid-cols-4 @min-[2220px]:grid-cols-5">
        {years.map((entry) => (
          <li key={entry.year}>
            {entry.winner === null ? (
              <EmptySlot entry={entry} onPick={() => setPickingYear(entry.year)} />
            ) : (
              <WinnerCard entry={entry} />
            )}
          </li>
        ))}
        </ol>
      </div>
      <GotyPicker
        entry={picking}
        onOpenChange={(open) => {
          if (!open) setPickingYear(null);
        }}
      />
    </>
  );
}

/**
 * Scales with the card (cqi against `.goty-sized`): ~12px on the wall's big
 * cards, ~8px on a phone. Larger than the library's `rounded-md` so the gold
 * frame's inner corners stay rounded — see `.goty-frame` in globals.css.
 */
const CARD_RADIUS = 'rounded-[clamp(8px,2.2cqi,12px)]';

const CARD_BUTTON =
  'goty-sized relative block aspect-3/4 w-full rounded-[clamp(8px,2.2cqi,12px)] text-left focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none';

function yearLabel(entry: GotyYear): string {
  return `${String(entry.year)}${entry.inProgress ? ' (so far)' : ''}`;
}

function WinnerCard({ entry }: { readonly entry: GotyYear }): React.ReactElement {
  // Read directly rather than through `useGamePanel()`, which throws outside a
  // provider — the wall renders in tests with no panel.
  const panel = useContext(GamePanelContext);
  const winner = entry.winner!;
  const staleNote = `No longer played in ${String(entry.year)}`;

  return (
    <article aria-label={yearLabel(entry)}>
      <button
        type="button"
        onClick={() => panel?.openGame({ id: winner.gameId })}
        aria-label={`Game of the Year ${yearLabel(entry)}: ${winner.title}${entry.stale ? ` — ${staleNote}` : ''}`}
        title={winner.title}
        className={CARD_BUTTON}
      >
        <FoilCard tone="goty" radiusClassName={CARD_RADIUS}>
          <GotyFace year={entry.year}>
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
                sizes="(max-width: 640px) 50vw, (max-width: 1536px) 30vw, 480px"
                draggable={false}
                className="object-cover"
              />
            )}
          </span>
          </GotyFace>
          {entry.stale ? (
            <span
              title={staleNote}
              className="absolute top-[calc(var(--goty-edge)+0.5rem)] right-[calc(var(--goty-edge)+0.5rem)] z-20 flex size-6 items-center justify-center rounded-full bg-amber-500 text-sm font-bold text-black shadow-md"
            >
              !
            </span>
          ) : null}
        </FoilCard>
      </button>
    </article>
  );
}

function EmptySlot({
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
        className={`${CARD_BUTTON} border-border hover:border-foreground/40 hover:bg-muted/40 text-muted-foreground hover:text-foreground flex flex-col items-center justify-center gap-2 border-2 border-dashed transition-colors`}
      >
        <Plus className="size-7" aria-hidden />
        <span className="text-sm font-medium">Pick a game</span>
        <span aria-hidden className="goty-band goty-band--empty">
          <span>GOTY {entry.year}</span>
        </span>
      </button>
    </article>
  );
}
