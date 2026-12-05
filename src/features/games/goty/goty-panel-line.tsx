'use client';

import Link from 'next/link';
import { AlertTriangle, Award } from 'lucide-react';
import { useState } from 'react';

import { toast } from '@/components/ui/toast';
import type { GotyYear } from '@/server/games/goty';
import { clearGameOfTheYearAction, getGotyYearAction } from '../goty-actions';
import { GotyPicker } from './goty-picker';

/**
 * The game panel's "Game of the Year 2025" line, with Change and Remove
 * (owner, 2026-12-04). The Game of the Year card itself is wordless and
 * carries no menu, so this is where a pick is changed or taken back.
 *
 * Change fetches the year's candidates on demand (`getGotyYearAction`) —
 * opening the panel never pays for them — and reuses the wall's picker.
 */
export function GotyPanelLine({
  goty,
  onChanged,
}: {
  readonly goty: { readonly year: number; readonly stale: boolean };
  /** The pick changed — the panel re-fetches, since this game may no longer be a winner. */
  readonly onChanged: () => void;
}): React.ReactElement {
  const [entry, setEntry] = useState<GotyYear | null>(null);
  const [busy, setBusy] = useState(false);

  async function change(): Promise<void> {
    setBusy(true);
    try {
      const loaded = await getGotyYearAction(goty.year);
      if (loaded === null) toast.error(`Nothing was played in ${String(goty.year)} to pick from.`);
      else setEntry(loaded);
    } finally {
      setBusy(false);
    }
  }

  async function remove(): Promise<void> {
    setBusy(true);
    try {
      const result = await clearGameOfTheYearAction(goty.year);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Removed your Game of the Year for ${String(goty.year)}`);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const action =
    'hover:text-foreground underline-offset-2 transition-colors hover:underline disabled:opacity-50';

  return (
    <div className="mt-1.5 flex flex-col items-center gap-0.5 text-sm">
      <span className="text-muted-foreground inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
        <Link
          href="/games/goty"
          className="hover:text-foreground inline-flex items-center gap-1 transition-colors"
        >
          <Award className="size-3.5 text-amber-500" aria-hidden />
          Game of the Year {goty.year}
        </Link>
        <span aria-hidden>·</span>
        <button type="button" className={action} disabled={busy} onClick={() => void change()}>
          Change
        </button>
        <span aria-hidden>·</span>
        <button type="button" className={action} disabled={busy} onClick={() => void remove()}>
          Remove
        </button>
      </span>
      {goty.stale ? (
        <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="size-3.5" aria-hidden />
          No longer played in {goty.year}
        </span>
      ) : null}
      <GotyPicker
        entry={entry}
        onOpenChange={(open) => {
          if (!open) setEntry(null);
        }}
        onPicked={() => onChanged()}
      />
    </div>
  );
}
