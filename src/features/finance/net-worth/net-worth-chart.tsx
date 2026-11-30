'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { EmptyState } from '@/components/finance/empty-state';
import { TOOLTIP_STYLES } from '@/components/ui/chart-utils';
import {
  formatAxisDollars,
  formatTooltipDollars,
} from '@/features/finance/dashboard/charts/chart-utils';

export interface NetWorthPoint {
  readonly label: string;
  readonly netWorthCents: number;
}

/**
 * Net worth moves a few percent a month on a six-figure base, so an axis from
 * $0 draws a flat line. Zoom to the range actually covered, padded a little.
 * Deliberately not `computeChartDomain`, which always includes zero — right for
 * income and spending bars, wrong here.
 */
function netWorthDomain(values: readonly number[]): [number, number] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.25, Math.abs(max) * 0.02, 100_00);
  return [Math.floor((min - pad) / 100_00) * 100_00, Math.ceil((max + pad) / 100_00) * 100_00];
}

/** Net worth at each month's end. Same axis and tooltip formatting as the dashboard's charts. */
export function NetWorthChart({
  points,
}: {
  readonly points: readonly NetWorthPoint[];
}): React.ReactElement {
  if (points.length < 2) {
    return <EmptyState>The chart starts once there are balances for two months.</EmptyState>;
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          domain={netWorthDomain(points.map((point) => point.netWorthCents))}
          tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
          tickLine={false}
          axisLine={false}
          tickFormatter={formatAxisDollars}
          width={64}
        />
        <Tooltip formatter={(value) => formatTooltipDollars(Number(value))} {...TOOLTIP_STYLES} />
        <Line
          type="monotone"
          dataKey="netWorthCents"
          name="Net worth"
          stroke="var(--color-chart-income)"
          strokeWidth={2}
          dot={{ r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
