import { formatHours, hours } from '@/server/games/hours';

/** Axis + tooltip label for a tenths-of-an-hour value. */
export function formatAxisHours(tenths: number): string {
  return formatHours(hours(Math.round(tenths)));
}

/**
 * A y-axis that starts at zero and climbs in round steps — 0, 250h, 500h,
 * 750h, 1000h rather than ending on the raw maximum (the old
 * `computeChartDomain` put "804.7h" and "184" at the top of the Trends
 * charts, 2026-12-04). Four steps, each 1, 2, 2.5 or 5 times a power of ten,
 * the smallest that clears the biggest value. An all-zero series still gets
 * four distinct ticks, so Recharts never prints the same label five times.
 *
 * Every value these charts plot is an integer — a count, or tenths of an
 * hour — so a fractional step is rounded up to a whole one.
 *
 * Deliberately separate from Finance's own `computeChartDomain`
 * (`src/features/finance/dashboard/charts/chart-utils.ts`) — see
 * `@/components/ui/chart-utils`'s doc comment for why the modules keep their
 * own axis rules.
 */
export function niceAxis(
  values: readonly number[],
  steps = 4,
): { readonly domain: [number, number]; readonly ticks: number[] } {
  const max = Math.max(0, ...values);
  const tickSet = (step: number): number[] => Array.from({ length: steps + 1 }, (_u, i) => i * step);
  if (max === 0) return { domain: [0, steps], ticks: tickSet(1) };

  const raw = max / steps;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const multiple = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= raw) ?? 10;
  const step = Math.max(1, Math.ceil(multiple * magnitude));
  return { domain: [0, step * steps], ticks: tickSet(step) };
}
