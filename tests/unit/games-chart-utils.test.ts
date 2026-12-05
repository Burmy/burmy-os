import { describe, expect, it } from 'vitest';

import { formatAxisHours, niceAxis } from '@/features/games/dashboard/chart-utils';

describe('formatAxisHours', () => {
  it('renders whole hours compactly', () => {
    expect(formatAxisHours(5320)).toBe('532h');
  });

  it('renders zero as 0h rather than an empty label', () => {
    expect(formatAxisHours(0)).toBe('0h');
  });
});

describe('niceAxis', () => {
  it('rounds the top of the axis up to a round step instead of the raw maximum', () => {
    // 804.7h (tenths) → steps of 250h → 0 … 1000h.
    expect(niceAxis([2000, 8047])).toEqual({ domain: [0, 10000], ticks: [0, 2500, 5000, 7500, 10000] });
    // 184 trophies → steps of 50 → 0 … 200.
    expect(niceAxis([90, 184]).ticks).toEqual([0, 50, 100, 150, 200]);
  });

  it('keeps counts whole — a 2.5 step becomes 3', () => {
    expect(niceAxis([9]).ticks).toEqual([0, 3, 6, 9, 12]);
    expect(niceAxis([6]).ticks).toEqual([0, 2, 4, 6, 8]);
  });

  it('always starts at zero and always clears the maximum', () => {
    for (const max of [1, 7, 13, 99, 101, 558, 5583, 37241]) {
      const { domain, ticks } = niceAxis([max]);
      expect(domain[0]).toBe(0);
      expect(domain[1]).toBeGreaterThanOrEqual(max);
      expect(new Set(ticks).size).toBe(5);
    }
  });

  it('gives an empty or all-zero series four distinct ticks, never NaN', () => {
    expect(niceAxis([])).toEqual({ domain: [0, 4], ticks: [0, 1, 2, 3, 4] });
    expect(niceAxis([0, 0])).toEqual({ domain: [0, 4], ticks: [0, 1, 2, 3, 4] });
  });
});
