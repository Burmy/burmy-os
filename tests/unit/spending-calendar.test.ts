import { describe, expect, it } from 'vitest';

import { buildSpendingCalendar, buildYearCalendar } from '@/server/finance/spending-calendar';

describe('buildSpendingCalendar', () => {
  it('lays the month out in Sunday-first weeks, padded at both ends', () => {
    // November 2026 starts on a Sunday and has 30 days.
    const { weeks } = buildSpendingCalendar(2026, 11, []);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]?.day).toBe(1);
    expect(weeks[4]![1]?.day).toBe(30);
    expect(weeks[4]!.slice(2).every((cell) => cell === null)).toBe(true);

    // October 2026 starts on a Thursday: four blanks first.
    const october = buildSpendingCalendar(2026, 10, []);
    expect(october.weeks[0]!.slice(0, 4)).toEqual([null, null, null, null]);
    expect(october.weeks[0]![4]?.date).toBe('2026-10-01');
  });

  it('shades on a square-root scale of the biggest day', () => {
    const { weeks, maxCents } = buildSpendingCalendar(2026, 11, [
      { day: 1, amountCents: 100_000 },
      { day: 2, amountCents: 25_000 },
      { day: 3, amountCents: 600 },
    ]);
    const days = weeks.flat().filter((cell) => cell !== null);
    expect(maxCents).toBe(100_000);
    expect(days[0]?.level).toBe(4);
    // sqrt(0.25) * 4 = 2 — linear would have said 1.
    expect(days[1]?.level).toBe(2);
    // A tiny day still shows: never below level 1 once anything was spent.
    expect(days[2]?.level).toBe(1);
    expect(days[3]?.level).toBe(0);
  });

  it('leaves a day whose refunds beat its charges unshaded', () => {
    const { weeks } = buildSpendingCalendar(2026, 11, [
      { day: 1, amountCents: 5_000 },
      { day: 2, amountCents: -2_000 },
    ]);
    const days = weeks.flat().filter((cell) => cell !== null);
    expect(days[1]).toMatchObject({ amountCents: -2_000, level: 0 });
  });
});

describe('buildYearCalendar', () => {
  it('shades from the cheapest month to the dearest, leaving months past the newest import empty', () => {
    const { months, maxCents } = buildYearCalendar(
      [
        { month: 1, expenseCents: 400_000 },
        { month: 2, expenseCents: 100_000 },
        { month: 3, expenseCents: 0 },
        { month: 4, expenseCents: 900_000 },
      ],
      3,
    );
    expect(months).toHaveLength(12);
    // April is past the newest month: it neither counts toward the scale nor shows.
    expect(maxCents).toBe(400_000);
    expect(months[3]).toEqual({ month: 4, expenseCents: 0, level: 0, hasData: false });
    // Feb is the cheapest month with spending → 1; Mar spent nothing → 0.
    expect(months.map((m) => m.level).slice(0, 3)).toEqual([4, 1, 0]);
    expect(months[2]?.hasData).toBe(true);
  });

  it('spreads months that differ by only a few percent across the shades', () => {
    const { months } = buildYearCalendar(
      [400_000, 410_000, 420_000, 430_000].map((expenseCents, index) => ({ month: index + 1, expenseCents })),
      4,
    );
    expect(months.slice(0, 4).map((m) => m.level)).toEqual([1, 2, 3, 4]);
  });
});
