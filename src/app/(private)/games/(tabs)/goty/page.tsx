import type { Metadata } from 'next';

import { PageHeader } from '@/components/ui/page-header';
import { GotyWall } from '@/features/games/goty/goty-wall';
import { requireOwner } from '@/server/auth/owner';
import { listDlc } from '@/server/db/games/dlc';
import { listGameStatRows } from '@/server/db/games/games';
import { listGotyPicks } from '@/server/db/games/goty';
import { listPlayYears } from '@/server/db/games/play-years';
import { buildGotyYears } from '@/server/games/goty';

export const metadata: Metadata = { title: 'Game of the Year — Burmy' };

export default async function GamesGotyPage(): Promise<React.ReactElement> {
  const owner = await requireOwner();
  const [rows, playYears, dlc, picks] = await Promise.all([
    listGameStatRows(owner.userId),
    listPlayYears(owner.userId),
    listDlc(owner.userId),
    listGotyPicks(owner.userId),
  ]);

  // The clock is read here and passed down, as on the Stats page.
  const currentYear = new Date().getUTCFullYear();
  const years = buildGotyYears(rows, playYears, dlc, picks, currentYear);

  return (
    <div className="space-y-8">
      <PageHeader title="Game of the Year" />
      <GotyWall years={years} />
    </div>
  );
}
