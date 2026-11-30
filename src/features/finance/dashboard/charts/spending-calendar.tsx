import Link from 'next/link';

import { cn } from '@/lib/utils';
import { MONTH_ABBREVIATIONS } from '@/server/finance/grid';
import { cents, format } from '@/server/finance/money';
import type {
  CalendarDay,
  CalendarMonth,
  SpendingCalendar as SpendingCalendarData,
} from '@/server/finance/spending-calendar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * Strength of the expense color for each level — one hue, light to dark
 * (sequential), mixed into the surface so it holds in both themes. Level 0 is
 * the plain surface: a day with nothing spent should look like nothing.
 */
const LEVEL_MIX = ['0%', '18%', '34%', '52%', '72%'] as const;

/** A calendar cell's amount: whole dollars ("$84"), compact from $1,000 ("$2.1K"). The tooltip has the cents. */
const wholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const compactDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

function cellAmount(amountCents: number): string {
  const dollars = amountCents / 100;
  return dollars >= 1000 ? compactDollars.format(dollars) : wholeDollars.format(dollars);
}

function fill(level: CalendarDay['level']): string | undefined {
  if (level === 0) return undefined;
  return `color-mix(in oklab, var(--color-chart-expense) ${LEVEL_MIX[level]}, transparent)`;
}

/**
 * The month as a calendar, each day shaded by what was spent (owner request,
 * 2026-11-30). Every day is a link to that day's transactions. The shading is
 * `buildSpendingCalendar`'s five steps; the amount is printed too, so the
 * shade is never the only way to read a day.
 */
export function SpendingCalendar({
  year,
  month,
  calendar,
}: {
  readonly year: number;
  readonly month: number;
  readonly calendar: SpendingCalendarData;
}): React.ReactElement {
  const monthLabel = MONTH_ABBREVIATIONS[month - 1] ?? '';

  return (
    <div className="space-y-2">
      <nav className="grid grid-cols-7 gap-1" aria-label={`Spending per day, ${monthLabel} ${year}`}>
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} aria-hidden="true" className="text-muted-foreground pb-1 text-center text-xs">
            {weekday}
          </div>
        ))}
        {calendar.weeks.flatMap((week, weekIndex) =>
          week.map((day, dayIndex) =>
            day === null ? (
              <div key={`pad-${weekIndex}-${dayIndex}`} aria-hidden="true" />
            ) : (
              <Link
                key={day.date}
                href={`/finance/transactions?year=${year}&month=${month}&day=${day.day}`}
                aria-label={`${monthLabel} ${day.day}: ${day.amountCents > 0 ? format(cents(day.amountCents)) : 'nothing spent'}`}
                title={`${monthLabel} ${day.day} — ${day.amountCents > 0 ? format(cents(day.amountCents)) : 'nothing spent'}`}
                className={cn(
                  'flex aspect-[4/3] min-h-11 flex-col justify-between rounded-md border p-1.5 text-xs outline-none',
                  'hover:ring-foreground/40 focus-visible:ring-ring hover:ring-1 focus-visible:ring-2',
                  day.level === 0 && 'border-dashed',
                )}
                style={{ backgroundColor: fill(day.level) }}
              >
                <span className="text-muted-foreground leading-none">{day.day}</span>
                {day.amountCents > 0 ? (
                  <span className="tabular self-end leading-none font-medium">
                    {cellAmount(day.amountCents)}
                  </span>
                ) : null}
              </Link>
            ),
          ),
        )}
      </nav>

      <CalendarLegend />
    </div>
  );
}

/**
 * The year as twelve tiles, shaded like the day calendar (owner request,
 * 2026-11-30). A tile opens that month's dashboard; `onOpenMonth` lets the
 * dashboard switch its own Month / This Year toggle back to Month, since the
 * toggle is component state that a same-route navigation does not reset.
 * Months past the newest import are drawn empty and are not links.
 */
export function YearSpendingCalendar({
  year,
  months,
  onOpenMonth,
}: {
  readonly year: number;
  readonly months: readonly CalendarMonth[];
  readonly onOpenMonth: () => void;
}): React.ReactElement {
  return (
    <div className="space-y-2">
      <nav className="grid grid-cols-3 gap-1.5 sm:grid-cols-4" aria-label={`Spending per month, ${year}`}>
        {months.map((tile) => {
          const label = MONTH_ABBREVIATIONS[tile.month - 1] ?? '';
          const className = cn(
            'flex min-h-16 flex-col justify-between rounded-md border p-2 text-xs outline-none',
            tile.level === 0 && 'border-dashed',
          );
          if (!tile.hasData) {
            return (
              <div key={tile.month} className={cn(className, 'text-muted-foreground/60')} aria-hidden="true">
                {label}
              </div>
            );
          }
          const amount = tile.expenseCents > 0 ? format(cents(tile.expenseCents)) : 'nothing spent';
          return (
            <Link
              key={tile.month}
              href={`/finance/monthly?year=${year}&month=${tile.month}`}
              onClick={onOpenMonth}
              aria-label={`${label} ${year}: ${amount}`}
              title={`${label} ${year} — ${amount}`}
              className={cn(
                className,
                'hover:ring-foreground/40 focus-visible:ring-ring hover:ring-1 focus-visible:ring-2',
              )}
              style={{ backgroundColor: fill(tile.level) }}
            >
              <span className="text-muted-foreground leading-none">{label}</span>
              {tile.expenseCents > 0 ? (
                <span className="tabular self-end text-sm leading-none font-medium">
                  {wholeDollars.format(tile.expenseCents / 100)}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <CalendarLegend />
    </div>
  );
}

function CalendarLegend(): React.ReactElement {
  return (
    <div className="text-muted-foreground flex items-center justify-end gap-1.5 text-xs" aria-hidden="true">
      <span>Less</span>
      {([1, 2, 3, 4] as const).map((level) => (
        <span key={level} className="size-3 rounded-sm border" style={{ backgroundColor: fill(level) }} />
      ))}
      <span>More</span>
    </div>
  );
}
