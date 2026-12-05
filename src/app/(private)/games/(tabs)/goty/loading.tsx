import { PageHeaderSkeleton, PageSkeleton } from '@/components/ui/page-skeleton';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * The wall's own shape: bare card-sized blocks in the wall's grid, one column
 * fewer than the library at the same width (see `goty-wall.tsx`). Its own
 * file for the reason `stats/loading.tsx` gives: without it this tab would
 * fall through to the Library's cover grid, and a dynamic route with no
 * `loading.tsx` is not prefetched at all (CLAUDE.md).
 */
export default function GamesGotyLoading(): React.ReactElement {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton withAction={false} />
      <div className="@container">
        <div className="grid grid-cols-2 gap-6 sm:gap-8 @min-[1472px]:grid-cols-3 @min-[1846px]:grid-cols-4 @min-[2220px]:grid-cols-5">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-3/4 w-full" />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}
