import { GamePanelProvider } from '@/features/games/panel/game-panel-provider';
import { SubNav } from '@/features/shell/nav';
import { requireOwner } from '@/server/auth/owner';

/**
 * Library / Upcoming / Stats / Game of the Year — the Games screens that share a persistent tab bar.
 *
 * `requireOwner()` here is defense-in-depth alongside the page-level calls each
 * page makes itself. A layout guard alone would not protect a page's Server
 * Actions (see CLAUDE.md), so this does not replace those calls.
 *
 * `GamePanelProvider` lives here, not in a page, so the Library and Upcoming
 * tabs open the same game panel in place — see `game-panel-provider.tsx`.
 */
export default async function GamesTabsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): Promise<React.ReactElement> {
  await requireOwner();

  const links = [
    { href: '/games/library', label: 'Library' },
    { href: '/games/upcoming', label: 'Upcoming' },
    { href: '/games/stats', label: 'Stats' },
    { href: '/games/goty', label: 'Game of the Year' },
  ];

  return (
    <GamePanelProvider>
      {/* `data-full-width`: the private layout drops its 1600px cap for the
          Games pages — see its comment. A cover gallery wants the width. */}
      <div className="space-y-6" data-full-width="">
        <SubNav links={links} />
        {children}
      </div>
    </GamePanelProvider>
  );
}
