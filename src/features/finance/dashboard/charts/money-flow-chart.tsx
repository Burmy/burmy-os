'use client';

import {
  Layer,
  Rectangle,
  ResponsiveContainer,
  Sankey,
  type SankeyLinkProps as LinkProps,
  type SankeyNodeProps as NodeProps,
  Tooltip,
} from 'recharts';

import { EmptyState } from '@/components/finance/empty-state';
import { TOOLTIP_STYLES } from '@/components/ui/chart-utils';
import {
  type CategoryAppearance,
  NEUTRAL_APPEARANCE,
} from '@/server/finance/category-appearance';
import type { FlowNode, FlowNodeKind, MoneyFlow } from '@/server/finance/money-flow';
import { formatTooltipDollars } from './chart-utils';

/** Whole dollars for a label ("$640", "$4,183"); the tooltip has the cents. */
const wholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/**
 * Money in on the left, money out on the right, every band as wide as its
 * dollars (owner request, 2026-11-30). The data is `buildMoneyFlow`'s, which
 * balances the two sides; this only draws it.
 *
 * Three columns, not two: sources → the month → destinations. With a single
 * source a two-column Sankey would do, but a month with refunds or a
 * shortfall has several, and splitting each source across every destination
 * would invent an attribution ("these refunds paid for Food") that the data
 * does not contain. A middle node says only what is true: it all went into
 * one pot, and came out of it like this.
 *
 * Colors follow MEANING on the left (green in, red for a shortfall) and the
 * CATEGORY on the right, the same color it wears in every other place.
 * Labels are text-colored, never series-colored, so they read in both themes.
 */

const KIND_COLORS: Partial<Record<FlowNodeKind, string>> = {
  income: 'var(--color-chart-income)',
  refunds: 'var(--color-chart-income)',
  'from-savings': 'var(--color-muted-foreground)',
  shortfall: 'var(--color-chart-net-negative)',
  other: 'var(--color-muted-foreground)',
  savings: 'var(--color-chart-income)',
  'left-over': 'var(--color-chart-income)',
};

interface ChartNode {
  readonly name: string;
  readonly color: string;
  readonly amountCents: number;
  readonly column: 0 | 1 | 2;
}

function colorFor(node: FlowNode, appearances: Readonly<Record<string, CategoryAppearance>>): string {
  if (node.kind === 'category') {
    return node.categoryId ? (appearances[node.categoryId]?.color ?? NEUTRAL_APPEARANCE.color) : NEUTRAL_APPEARANCE.color;
  }
  return KIND_COLORS[node.kind] ?? 'var(--color-muted-foreground)';
}

export function MoneyFlowChart({
  flow,
  appearances,
  period = 'month',
}: {
  readonly flow: MoneyFlow | null;
  readonly appearances: Readonly<Record<string, CategoryAppearance>>;
  /** Names the middle node and the empty state: "This month" or "This year". */
  readonly period?: 'month' | 'year';
}): React.ReactElement {
  if (flow === null) return <EmptyState>Nothing came in or went out this {period}.</EmptyState>;

  const nodes: ChartNode[] = [
    ...flow.sources.map((node) => ({
      name: node.label,
      color: colorFor(node, appearances),
      amountCents: node.amountCents,
      column: 0 as const,
    })),
    {
      name: period === 'year' ? 'This year' : 'This month',
      color: 'var(--color-foreground)',
      amountCents: flow.totalCents,
      column: 1 as const,
    },
    ...flow.targets.map((node) => ({
      name: node.label,
      color: colorFor(node, appearances),
      amountCents: node.amountCents,
      column: 2 as const,
    })),
  ];
  const middle = flow.sources.length;
  const links = [
    ...flow.sources.map((node, index) => ({ source: index, target: middle, value: node.amountCents })),
    ...flow.targets.map((node, index) => ({
      source: middle,
      target: middle + 1 + index,
      value: node.amountCents,
    })),
  ];

  // Tall enough that a one-line label fits beside every destination.
  const rows = Math.max(flow.sources.length, flow.targets.length);
  const height = Math.max(260, rows * 34 + 40);

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <Sankey
          data={{ nodes, links }}
          nodeWidth={10}
          nodePadding={18}
          sort={false}
          iterations={0}
          linkCurvature={0.5}
          // Off: Recharts' keyboard layer makes the whole SVG a tab stop, so a
          // mouse click drew a focus box around the chart (owner, 2026-11-30)
          // while adding nothing — screen readers get the figures from the
          // list below the chart instead.
          accessibilityLayer={false}
          margin={{ top: 24, right: 190, bottom: 8, left: 150 }}
          node={(props: NodeProps) => <FlowNodeShape {...props} />}
          link={(props: LinkProps) => <FlowLinkShape {...props} />}
        >
          <Tooltip
            {...TOOLTIP_STYLES}
            formatter={(value) => [formatTooltipDollars(Number(value)), 'Amount']}
          />
        </Sankey>
      </ResponsiveContainer>

      {/* The chart's numbers as text, for screen readers — a Sankey is only
          shapes otherwise. */}
      <dl className="sr-only">
        {flow.sources.map((node) => (
          <div key={node.key}>
            <dt>In: {node.label}</dt>
            <dd>{formatTooltipDollars(node.amountCents)}</dd>
          </div>
        ))}
        {flow.targets.map((node) => (
          <div key={node.key}>
            <dt>Out: {node.label}</dt>
            <dd>{formatTooltipDollars(node.amountCents)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function FlowNodeShape({ x, y, width, height, payload }: NodeProps): React.ReactElement {
  const node = payload as unknown as ChartNode;
  const amount = wholeDollars.format(node.amountCents / 100);
  const midY = y + height / 2;

  return (
    <Layer>
      <Rectangle x={x} y={y} width={width} height={Math.max(height, 1)} fill={node.color} radius={2} />
      {node.column === 1 ? (
        <text x={x + width / 2} y={y - 8} textAnchor="middle" fontSize={12}>
          <tspan fill="var(--color-muted-foreground)">{node.name} </tspan>
          <tspan fill="var(--color-foreground)" fontWeight={600}>
            {amount}
          </tspan>
        </text>
      ) : (
        <text
          x={node.column === 0 ? x - 8 : x + width + 8}
          y={midY}
          dy="0.35em"
          textAnchor={node.column === 0 ? 'end' : 'start'}
          fontSize={12}
        >
          <tspan fill="var(--color-foreground)">{node.name} </tspan>
          <tspan fill="var(--color-muted-foreground)">{amount}</tspan>
        </text>
      )}
    </Layer>
  );
}

function FlowLinkShape({
  sourceX,
  targetX,
  sourceY,
  targetY,
  sourceControlX,
  targetControlX,
  linkWidth,
  payload,
}: LinkProps): React.ReactElement {
  // A band takes the color of the end that isn't the middle: the source's on
  // the left half, the destination's on the right.
  const source = payload.source as unknown as ChartNode;
  const target = payload.target as unknown as ChartNode;
  const color = source.column === 0 ? source.color : target.color;
  return (
    <path
      d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
      fill="none"
      stroke={color}
      strokeWidth={Math.max(linkWidth, 1)}
      strokeOpacity={0.28}
      className="transition-[stroke-opacity] hover:[stroke-opacity:0.5]"
    />
  );
}
