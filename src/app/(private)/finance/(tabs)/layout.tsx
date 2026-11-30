import { SubNav } from '@/features/shell/nav';
import { requireOwner } from '@/server/auth/owner';
import { getNeedsReviewCount } from '@/server/db/finance/transactions';

/**
 * Monthly / Transactions / Review — the three "browse your finances" screens
 * that deserve a persistent tab bar, unlike Import (a focused task page with
 * its own back-link, kept a sibling outside this route group on purpose).
 *
 * Fixes a real discoverability gap: before this, Review was reachable only
 * via a conditional banner on Monthly that disappeared entirely once nothing
 * needed review, and Transactions only via a toolbar button. Both are now
 * always-visible tabs, exactly like Settings' own Accounts/Categories SubNav.
 *
 * `requireOwner()` here is defense-in-depth alongside the page-level calls
 * each of these three pages already makes themselves — a layout guard alone
 * would not protect their Server Actions (see CLAUDE.md), so this does not
 * replace those calls, only adds the count needed for the badge below.
 */
export default async function FinanceTabsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): Promise<React.ReactElement> {
  const owner = await requireOwner();
  const needsReviewCount = await getNeedsReviewCount(owner.userId);

  // Two tabs since 2026-11-30: Review was folded into Transactions (owner
  // request). Its count badge moved with it — it is the number of
  // transactions that need a category, which Transactions' own filter lists.
  const links = [
    { href: '/finance/monthly', label: 'Monthly' },
    // `exactOptionalPropertyTypes` is on — omit `badge` entirely when zero
    // rather than setting it to `undefined`. See CLAUDE.md.
    {
      href: '/finance/transactions',
      label: 'Transactions',
      ...(needsReviewCount > 0 ? { badge: needsReviewCount } : {}),
    },
    // Subscriptions and bills found in the history, with a 30-day calendar
    // (owner request, 2026-11-30).
    { href: '/finance/recurring', label: 'Recurring' },
    // Stated balances over time (owner request, 2026-11-30).
    { href: '/finance/net-worth', label: 'Net worth' },
  ];

  return (
    // `data-full-width`: the private layout drops its 1600px cap here as it
    // does for Games — the monthly grid and the charts want the width (owner,
    // 2026-10-19: "make the screen bigger as well just like games").
    <div className="space-y-6" data-full-width="">
      <SubNav links={links} />
      {children}
    </div>
  );
}
