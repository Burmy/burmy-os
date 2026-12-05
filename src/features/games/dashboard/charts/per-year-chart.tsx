'use client';

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { TOOLTIP_STYLES } from '@/components/ui/chart-utils';
import type { YearlyBreakdownRow } from '@/server/games/stats';
import { formatAxisHours, niceAxis } from '../chart-utils';

type Metric = 'started' | 'hours' | 'trophies';

const METRICS: Record<
  Metric,
  {
    readonly value: (row: YearlyBreakdownRow) => number;
    readonly name: string;
    readonly color: string;
    readonly format: (value: number) => string;
    readonly empty: string;
  }
> = {
  started: {
    value: (row) => row.startedCount,
    name: 'Games started',
    color: 'var(--color-chart-cat-2)',
    format: String,
    empty: 'No years with games yet.',
  },
  hours: {
    value: (row) => row.hoursTenths,
    name: 'Hours',
    color: 'var(--color-chart-cat-1)',
    format: formatAxisHours,
    empty: 'No years with play time yet.',
  },
  trophies: {
    value: (row) => row.achievements,
    name: 'Trophies',
    color: 'var(--color-chart-cat-3)',
    format: (value) => value.toLocaleString('en-US'),
    empty: 'No years with achievements yet.',
  },
};

/**
 * One of the three Trends charts — games started, hours and trophies per
 * year. BARS since 2026-12-04 (owner: "keep three, make taller"): each is a
 * year's TOTAL, a separate quantity per year, and a line between two totals
 * draws a ramp through months nobody measured. They replaced three
 * near-identical line-chart files.
 *
 * The year in progress is drawn faded — it is still filling up, and a full-
 * strength short bar at the end of the row reads as a bad year rather than an
 * unfinished one. Oldest first: an axis is read left to right, even though the
 * table under it is newest first.
 */
export function PerYearChart({
  rows,
  metric,
  currentYear,
}: {
  readonly rows: readonly YearlyBreakdownRow[];
  readonly metric: Metric;
  readonly currentYear: number;
}): React.ReactElement {
  const spec = METRICS[metric];
  if (rows.length === 0) {
    return <p className="text-muted-foreground py-12 text-center text-sm">{spec.empty}</p>;
  }

  const data = [...rows]
    .sort((a, b) => a.year - b.year)
    .map((row) => ({ year: row.year, value: spec.value(row) }));
  const axis = niceAxis(data.map((row) => row.value));

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} barCategoryGap="20%">
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
        <XAxis
          dataKey="year"
          tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          {...(metric === 'hours' ? { tickFormatter: formatAxisHours } : {})}
          domain={axis.domain}
          ticks={axis.ticks}
          allowDecimals={false}
          tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          tickLine={false}
          axisLine={false}
          width={metric === 'hours' ? 56 : 40}
        />
        <Tooltip
          formatter={(value) => [spec.format(Number(value)), spec.name]}
          labelFormatter={(label) => (Number(label) === currentYear ? `${String(label)} (in progress)` : String(label))}
          {...TOOLTIP_STYLES}
        />
        <Bar dataKey="value" name={spec.name} radius={[4, 4, 0, 0]} maxBarSize={28}>
          {data.map((row) => (
            <Cell
              key={row.year}
              fill={spec.color}
              fillOpacity={row.year === currentYear ? 0.45 : 1}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
