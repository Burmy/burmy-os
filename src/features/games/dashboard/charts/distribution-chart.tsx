'use client';

import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { TOOLTIP_STYLES } from '@/components/ui/chart-utils';
import { type DistributionSlice, capDistributionSlices } from '@/server/games/stats';
import { formatAxisHours } from '../chart-utils';

/** Matches `GENRE_CHART_LIMIT` in `stats.ts` — kept as its own constant so this cap holds for EVERY caller (platform, ownership, any future distribution), not only genre. */
const MAX_CHART_SLICES = 8;

/** `slices.length * 32 + 20` at the capped maximum (`MAX_CHART_SLICES` + one "Other" row) is 308px; this leaves a small margin and holds regardless of how the per-row math above it changes later. */
const MAX_CHART_HEIGHT = 340;

/** Longer than this and the fixed 110px axis collides with the bars — truncated with an ellipsis; the full name still shows in the tooltip on hover, since the tooltip reads the untruncated `label` off the data item, not this tick text. */
const MAX_LABEL_CHARS = 16;

function truncateLabel(label: string): string {
  return label.length > MAX_LABEL_CHARS ? `${label.slice(0, MAX_LABEL_CHARS - 1)}…` : label;
}

/** What a slice's `count` measures — a number of games, or tenths of an hour. */
export type DistributionUnit = 'games' | 'hours';

export function formatDistributionValue(unit: DistributionUnit, value: number): string {
  return unit === 'hours' ? formatAxisHours(value) : String(value);
}

/**
 * Horizontal bars, not a donut — a donut degrades badly past ~6 slices, and
 * genre counts routinely exceed that.
 *
 * A colour PER BAR, fixed to the bar's KEY (owner, 2026-12-04: "make these
 * diff colors"). The caller passes `colorOf`, built once from both the Games
 * and the Hours sets, so "PS5" keeps its colour when the switch reorders it —
 * the bars once took a palette colour by RANK, which would repaint a bar the
 * moment it moved. Without `colorOf` every bar takes `color`. Each bar
 * carries its value at its end either way.
 *
 * Caps at `MAX_CHART_SLICES` regardless of what the caller passes in. Genre
 * is capped a second time already, at the source in `buildGenreDistribution`
 * — capping here too is deliberate belt-and-braces so no future distribution
 * (or a change to genre's own cap) can reproduce the multi-thousand-pixel,
 * colliding-label chart this component used to render for every genre
 * COMBINATION in the library.
 */
export function DistributionChart({
  slices,
  emptyMessage,
  unit = 'games',
  color = 'var(--color-chart-cat-1)',
  colorOf,
}: {
  readonly slices: readonly DistributionSlice[];
  readonly emptyMessage: string;
  readonly unit?: DistributionUnit;
  readonly color?: string;
  /** A bar's colour from its slice key — stable across the Games · Hours switch. */
  readonly colorOf?: (key: string) => string;
}): React.ReactElement {
  if (slices.length === 0) {
    return <p className="text-muted-foreground py-12 text-center text-sm">{emptyMessage}</p>;
  }

  const capped = capDistributionSlices(slices, MAX_CHART_SLICES);
  const height = Math.min(MAX_CHART_HEIGHT, Math.max(120, capped.length * 32 + 20));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={[...capped]} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={8}>
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="label"
          width={110}
          tick={{ fontSize: 12, fill: 'var(--color-foreground)' }}
          tickLine={false}
          axisLine={false}
          tickFormatter={truncateLabel}
        />
        <Tooltip
          formatter={(value, _name, item) => {
            const percent = (item?.payload as DistributionSlice | undefined)?.percent ?? 0;
            return [
              `${formatDistributionValue(unit, Number(value))} (${percent.toFixed(0)}%)`,
              unit === 'hours' ? 'Hours' : 'Games',
            ];
          }}
          {...TOOLTIP_STYLES}
        />
        <Bar dataKey="count" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}>
          {colorOf === undefined
            ? null
            : capped.map((slice) => <Cell key={slice.key} fill={colorOf(slice.key)} />)}
          <LabelList
            dataKey="count"
            position="right"
            offset={8}
            formatter={(value: unknown) => formatDistributionValue(unit, Number(value))}
            style={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
