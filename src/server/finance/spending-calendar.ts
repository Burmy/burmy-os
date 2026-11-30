/**
 * The month as a calendar, each day shaded by what was spent (owner request,
 * 2026-11-30). Pure: no React, no database. The daily figures are
 * `getDailyTotalsForMonth`'s, already summed by SQL — the same ones behind
 * "Biggest spending day" and "Days with spending".
 *
 * SHADING IS A SQUARE-ROOT SCALE OF THE MONTH'S BIGGEST DAY, in five steps
 * (0 = nothing spent). Linear would let one mortgage day turn every other day
 * the palest shade; the square root keeps a $40 day visibly different from a
 * $4 one while the biggest day still reads as the biggest. A day whose net is
 * zero or negative (refunds beat charges) is level 0: nothing was spent.
 */

export interface CalendarDay {
  readonly day: number;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly amountCents: number;
  /** 0 (nothing spent) to 4 (the month's biggest day). */
  readonly level: 0 | 1 | 2 | 3 | 4;
}

export interface SpendingCalendar {
  /** Sunday-first weeks; `null` pads the days before the 1st and after the last. */
  readonly weeks: readonly (readonly (CalendarDay | null)[])[];
  readonly maxCents: number;
}

export function buildSpendingCalendar(
  year: number,
  month: number,
  dailyTotals: readonly { readonly day: number; readonly amountCents: number }[],
): SpendingCalendar {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const byDay = new Map(dailyTotals.map((row) => [row.day, row.amountCents]));
  const maxCents = Math.max(0, ...dailyTotals.map((row) => row.amountCents));

  const cells: (CalendarDay | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    const amountCents = byDay.get(day) ?? 0;
    cells.push({
      day,
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      amountCents,
      level: levelFor(amountCents, maxCents),
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (CalendarDay | null)[][] = [];
  for (let start = 0; start < cells.length; start += 7) weeks.push(cells.slice(start, start + 7));
  return { weeks, maxCents };
}

function levelFor(amountCents: number, maxCents: number): CalendarDay['level'] {
  if (amountCents <= 0 || maxCents <= 0) return 0;
  const level = Math.ceil(Math.sqrt(amountCents / maxCents) * 4);
  return Math.min(4, Math.max(1, level)) as CalendarDay['level'];
}
