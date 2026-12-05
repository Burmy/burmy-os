import { PageHeaderSkeleton, PageSkeleton } from '@/components/ui/page-skeleton';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * A wall of year cards — a year label over a cover, with two lines under it.
 * Its own file for the reason `stats/loading.tsx` gives: without it this tab
 * would fall through to the Library's cover grid, and a dynamic route with no
 * `loading.tsx` is not prefetched at all (CLAUDE.md).
 */
export default function GamesGotyLoading(): React.ReactElement {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton withAction={false} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-6 gap-y-10">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-6 w-16" />
            <Skeleton className="aspect-3/4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}
