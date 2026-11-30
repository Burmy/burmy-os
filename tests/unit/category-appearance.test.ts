import { describe, expect, it } from 'vitest';

import { CATEGORY_ICONS } from '@/components/finance/category-icon';
import {
  CATEGORY_COLOR_KEYS,
  CATEGORY_ICON_KEYS,
  categoryAppearanceMap,
  defaultIconFor,
  resolveCategoryAppearance,
} from '@/server/finance/category-appearance';

describe('defaultIconFor', () => {
  it("picks a sensible icon for the owner's real category names", () => {
    expect(defaultIconFor('Mortgage')).toBe('house');
    expect(defaultIconFor('Car Payments')).toBe('car');
    expect(defaultIconFor('Gas')).toBe('fuel');
    expect(defaultIconFor('Gym')).toBe('dumbbell');
    expect(defaultIconFor('Gann Kickboxing')).toBe('dumbbell');
    expect(defaultIconFor('Amazon')).toBe('package');
    expect(defaultIconFor('Food')).toBe('utensils');
    expect(defaultIconFor('Shopping')).toBe('shopping-bag');
    expect(defaultIconFor('Apple')).toBe('smartphone');
    expect(defaultIconFor('Charity')).toBe('heart-handshake');
    expect(defaultIconFor('Health')).toBe('heart-pulse');
    expect(defaultIconFor('Stocks')).toBe('trending-up');
    expect(defaultIconFor('Gaming')).toBe('gamepad');
    expect(defaultIconFor('AI Stuff')).toBe('sparkles');
    expect(defaultIconFor('Travel')).toBe('plane');
    expect(defaultIconFor('Other')).toBe('ellipsis');
  });

  it('falls back to a tag for a name it does not recognise', () => {
    expect(defaultIconFor('Simpli')).toBe('tag');
    expect(defaultIconFor('')).toBe('tag');
  });

  it('matches a short keyword only as a whole word', () => {
    // "ai" must not fire inside "repair", nor "car" inside "cardio".
    expect(defaultIconFor('Repair')).toBe('wrench');
    expect(defaultIconFor('Cardio')).toBe('tag');
  });

  it('matches a longer keyword as a word prefix', () => {
    expect(defaultIconFor('Groceries')).toBe('cart');
  });
});

describe('resolveCategoryAppearance', () => {
  it("uses the owner's stored pick when it is a known key", () => {
    const appearance = resolveCategoryAppearance({ name: 'Food', sortOrder: 0, icon: 'coffee', color: 'cat-9' });
    expect(appearance).toEqual({ colorKey: 'cat-9', color: 'var(--color-chart-cat-9)', icon: 'coffee' });
  });

  it('derives the color from the position and the icon from the name when nothing is picked', () => {
    expect(resolveCategoryAppearance({ name: 'Gas', sortOrder: 2, icon: null, color: null })).toEqual({
      colorKey: 'cat-3',
      color: 'var(--color-chart-cat-3)',
      icon: 'fuel',
    });
  });

  it('wraps the position around the palette rather than running off its end', () => {
    expect(resolveCategoryAppearance({ name: 'X', sortOrder: 16 }).colorKey).toBe('cat-1');
  });

  it('ignores a stored value that is not a known key', () => {
    const appearance = resolveCategoryAppearance({ name: 'Gas', sortOrder: 0, icon: 'rocket', color: '#ff0000' });
    expect(appearance.icon).toBe('fuel');
    expect(appearance.colorKey).toBe('cat-1');
  });

  it('keys the map by category id', () => {
    const map = categoryAppearanceMap([{ id: 'a', name: 'Food', sortOrder: 1 }]);
    expect(map.a?.icon).toBe('utensils');
  });
});

describe('the key lists', () => {
  it('has a Lucide icon for every icon key', () => {
    for (const key of CATEGORY_ICON_KEYS) expect(CATEGORY_ICONS[key]).toBeDefined();
  });

  it('has one color key per --chart-cat-N variable', () => {
    expect(CATEGORY_COLOR_KEYS).toHaveLength(16);
  });
});
