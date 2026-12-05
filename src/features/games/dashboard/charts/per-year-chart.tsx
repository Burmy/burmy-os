'use client';

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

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
 *
 * A line runs across the bar tops (owner, 2026-12-04: "add lines to the bar as
 * well") so the direction reads at a glance. It is drawn in the text ink, not
 * the bar colour, or it would vanish into the bars it sits on. The last step,
 * into the year in progress, is DASHED — the same honesty as the faded bar: a
 * solid line falling into a half-finished year reads as a decline. The line
 * plots the same value as the bar, so it stays out of the tooltip.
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

  const sorted = [...rows].sort((a, b) => a.year - b.year);
  const inProgressIndex = sorted.findIndex((row) => row.year === currentYear);
  const data = sorted.map((row, index) => {
    const value = spec.value(row);
    return {
      year: row.year,
      value,
      // Solid through finished years; dashed for the one step into this year.
      done: index === inProgressIndex ? null : value,
      partial: inProgressIndex > 0 && (index === inProgressIndex || index === inProgressIndex - 1) ? value : null,
    };
  });
  const axis = niceAxis(data.map((row) => row.value));
  const dot = { r: 3, fill: 'var(--color-foreground)', stroke: 'var(--color-card)', strokeWidth: 2 };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} barCategoryGap="20%">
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
        <Line
          dataKey="done"
          type="linear"
          stroke="var(--color-foreground)"
          strokeOpacity={0.6}
          strokeWidth={2}
          dot={dot}
          activeDot={false}
          tooltipType="none"
          isAnimationActive={false}
        />
        <Line
          dataKey="partial"
          type="linear"
          stroke="var(--color-foreground)"
          strokeOpacity={0.6}
          strokeWidth={2}
          strokeDasharray="4 4"
          dot={(props: { cx?: number; cy?: number; index?: number }) =>
            props.index === inProgressIndex && props.cx !== undefined && props.cy !== undefined ? (
              <circle key="in-progress" cx={props.cx} cy={props.cy} {...dot} fillOpacity={0.6} />
            ) : (
              <g key={`none-${String(props.index)}`} />
            )
          }
          activeDot={false}
          tooltipType="none"
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
