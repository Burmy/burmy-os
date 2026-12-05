'use client';

import Image from 'next/image';
import { Check, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { formatHours, hours } from '@/server/games/hours';
import type { GotyCandidate, GotyYear } from '@/server/games/goty';
import { PLATFORM_LABELS } from '@/server/games/taxonomy';
import { setGameOfTheYearAction } from '../goty-actions';

/**
 * Picks one year's winner from that year's Played list, most hours first.
 *
 * Its own dialog rather than the shared `PickerDialog`: this one shows covers
 * and each game's hours IN THAT YEAR — the reason it is a contender — and
 * greys out a game that already won another year (owner: a game wins once).
 * Single-select commits on click, like `PickerDialog`.
 */
export function GotyPicker({
  entry,
  onOpenChange,
  onPicked,
}: {
  /** The year being picked for; `null` closes the dialog. */
  readonly entry: GotyYear | null;
  readonly onOpenChange: (open: boolean) => void;
  /** After a pick is saved — the wall flips the card, the panel refreshes. */
  readonly onPicked?: (year: number, gameId: string) => void;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);

  const candidates = entry?.candidates;
  const visible = useMemo(() => {
    const list = candidates ?? [];
    const needle = fold(query);
    return needle === '' ? list : list.filter((candidate) => fold(candidate.title).includes(needle));
  }, [candidates, query]);

  async function pick(candidate: GotyCandidate): Promise<void> {
    if (entry === null) return;
    setPendingId(candidate.gameId);
    try {
      const result = await setGameOfTheYearAction(entry.year, candidate.gameId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${candidate.title} is your Game of the Year for ${String(entry.year)}`);
      setQuery('');
      onOpenChange(false);
      onPicked?.(entry.year, candidate.gameId);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (!open) setQuery('');
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Game of the Year {entry?.year}</DialogTitle>
          <DialogDescription>
            The games you played in {entry?.year}, most hours first.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search this year's games"
            aria-label="Search games"
            className="pl-9"
          />
        </div>

        <ul className="h-96 space-y-0.5 overflow-y-auto">
          {visible.length === 0 ? (
            <li className="text-muted-foreground p-4 text-sm">Nothing matches.</li>
          ) : (
            visible.map((candidate) => {
              const current = entry?.winner?.gameId === candidate.gameId;
              const taken = candidate.wonYear !== null;
              const detail = taken
                ? `Game of the Year ${String(candidate.wonYear)}`
                : `${PLATFORM_LABELS[candidate.platform]} · ${formatHours(hours(candidate.hoursTenths))} in ${String(entry?.year)}`;
              return (
                <li key={candidate.gameId}>
                  <button
                    type="button"
                    disabled={taken || pendingId !== null}
                    onClick={() => void pick(candidate)}
                    aria-label={`${candidate.title} — ${detail}`}
                    aria-pressed={current}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors',
                      'hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none',
                      'disabled:cursor-not-allowed disabled:hover:bg-transparent',
                      taken && 'opacity-45',
                      current && 'bg-muted/50',
                    )}
                  >
                    <span className="bg-muted relative block h-12 w-9 shrink-0 overflow-hidden rounded">
                      {candidate.coverUrl === null ? (
                        <span
                          className="text-muted-foreground flex h-full items-center justify-center text-xs font-semibold"
                          aria-hidden
                        >
                          {candidate.title.trim().charAt(0).toUpperCase()}
                        </span>
                      ) : (
                        <Image src={candidate.coverUrl} alt="" fill sizes="36px" className="object-cover" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{candidate.title}</span>
                      <span className="text-muted-foreground tabular block truncate text-xs">{detail}</span>
                    </span>
                    {current ? <Check className="text-foreground size-4 shrink-0" aria-hidden /> : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Case- and apostrophe-insensitive, like `PickerDialog`'s search. */
function fold(text: string): string {
  return text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();
}
