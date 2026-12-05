'use client';

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { TOOLTIP_STYLES } from '@/components/ui/chart-utils';
import type { DistributionSlice } from '@/server/games/stats';
import { formatAxisHours, niceAxis } from '../chart-utils';
import { type DistributionUnit, formatDistributionValue } from './distribution-chart';

/**
 * Five fixed 1★–5★ buckets, not the shared `DistributionChart` — that
 * component sorts by size and drops empty keys, both wrong for a closed 1-5
 * ordinal scale: a library with 3★ and 5★ games but no 4★ must still show 4★
 * as a real zero. `buildBreakdowns` builds the five buckets in order, zeros
 * included; this only draws them.
 *
 * One hue, pale at 1★ to full strength at 5★ (2026-12-04): a rating is an
 * ORDERED scale, so its colour is a ramp, not five unrelated hues.
 */
const RAMP = [0.4, 0.55, 0.7, 0.85, 1] as const;

export function RatingDistributionChart({
  buckets,
  unit = 'games',
  color = 'var(--color-chart-cat-1)',
}: {
  readonly buckets: readonly DistributionSlice[];
  readonly unit?: DistributionUnit;
  readonly color?: string;
}): React.ReactElement {
  if (buckets.every((bucket) => bucket.count === 0)) {
    return <p className="text-muted-foreground py-12 text-center text-sm">No ratings recorded yet.</p>;
  }

  const axis = niceAxis(buckets.map((bucket) => bucket.count));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={[...buckets]} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }} tickLine={false} axisLine={false} />
        <YAxis
          domain={axis.domain}
          ticks={axis.ticks}
          {...(unit === 'hours' ? { tickFormatter: formatAxisHours } : {})}
          tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          tickLine={false}
          axisLine={false}
          width={unit === 'hours' ? 56 : 40}
          allowDecimals={false}
        />
        <Tooltip
          formatter={(value) => [formatDistributionValue(unit, Number(value)), unit === 'hours' ? 'Hours' : 'Games']}
          {...TOOLTIP_STYLES}
        />
        <Bar dataKey="count" fill={color} radius={[4, 4, 0, 0]} maxBarSize={40}>
          {buckets.map((bucket, index) => (
            <Cell key={bucket.key} fill={color} fillOpacity={RAMP[index] ?? 1} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
