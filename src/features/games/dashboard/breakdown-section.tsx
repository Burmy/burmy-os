'use client';

import { useState } from 'react';

import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import type { Breakdowns } from '@/server/games/stats';
import { DistributionChart } from './charts/distribution-chart';
import { RatingDistributionChart } from './charts/rating-distribution-chart';

type Measure = 'games' | 'hours';

/**
 * Platforms, ownership, genres and ratings — counted in games or in hours
 * (owner, 2026-12-04). One switch for all four, so the section always answers
 * one question at a time. Both sets arrive precomputed (`buildBreakdowns`);
 * the switch only picks which one to draw.
 *
 * The section frame is drawn here rather than with `Section`, because the
 * switch belongs in the heading row and `Section` has no slot for it.
 */
export function BreakdownSection({
  breakdowns,
}: {
  readonly breakdowns: Breakdowns;
}): React.ReactElement {
  const [measure, setMeasure] = useState<Measure>('games');
  const set = breakdowns[measure];
  const color = measure === 'hours' ? 'var(--color-chart-cat-1)' : 'var(--color-chart-cat-2)';

  return (
    <section className="rounded-md bg-card p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-medium">Breakdown</h2>
          <p className="text-muted-foreground text-xs">
            {measure === 'games'
              ? 'How many games — a collection counts as the titles inside it.'
              : 'Where your hours went — DLC included.'}
          </p>
        </div>
        <SegmentedToggle
          value={measure}
          onChange={setMeasure}
          className="bg-muted/50"
          options={[
            { value: 'games', label: 'Games' },
            { value: 'hours', label: 'Hours' },
          ]}
        />
      </div>
      <div className="mt-5 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <ChartBlock label="Platforms">
          <DistributionChart
            slices={set.platforms}
            unit={measure}
            color={color}
            emptyMessage="No platforms recorded yet."
          />
        </ChartBlock>
        <ChartBlock label="Physical vs digital">
          <DistributionChart
            slices={set.ownership}
            unit={measure}
            color={color}
            emptyMessage="No ownership recorded yet."
          />
        </ChartBlock>
        <ChartBlock label="Genres">
          <DistributionChart
            slices={set.genres}
            unit={measure}
            color={color}
            emptyMessage="No genres yet — add cover art to fill these in."
          />
        </ChartBlock>
        <ChartBlock label="Ratings">
          <RatingDistributionChart buckets={set.ratings} unit={measure} color={color} />
        </ChartBlock>
      </div>
    </section>
  );
}

/** A plain label over one chart inside a section — never a nested bordered box. */
export function ChartBlock({
  label,
  hint,
  children,
}: {
  readonly label: string;
  /** A short qualifier after the label, for a chart whose figure is an approximation. */
  readonly hint?: string;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <div>
      <h3 className="text-muted-foreground mb-2 text-xs font-medium">
        {label}
        {hint === undefined ? null : (
          <span className="ml-1.5 font-normal opacity-80">· {hint}</span>
        )}
      </h3>
      {children}
    </div>
  );
}
