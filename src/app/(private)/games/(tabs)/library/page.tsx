import type { Metadata } from 'next';

import { LibraryView } from '@/features/games/library/library-view';
import { requireOwner } from '@/server/auth/owner';
import { listGames } from '@/server/db/games/games';
import { listGotyPicks } from '@/server/db/games/goty';

export const metadata: Metadata = { title: 'Games — Burmy' };

export default async function GamesLibraryPage(): Promise<React.ReactElement> {
  const owner = await requireOwner();
  const [games, picks] = await Promise.all([listGames(owner.userId), listGotyPicks(owner.userId)]);
  // A plain record, not a Map, so it crosses to the client as ordinary JSON.
  const gotyYears = Object.fromEntries(picks.map((pick) => [pick.gameId, pick.year]));

  return <LibraryView games={games} gotyYears={gotyYears} />;
}
