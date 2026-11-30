/**
 * One color and one icon per category, everywhere it appears (owner request,
 * 2026-11-30): the grid's column headers, every category picker, the category
 * bars and the money-flow chart. Pure: no React, no database.
 *
 * STORED OR DERIVED. `finance_categories.color` and `.icon` (both in the
 * schema since M1, unused until now) hold the owner's pick from Settings →
 * Categories. A category with nothing picked gets a default:
 *
 *  - icon: from its name ("Gas" → fuel, "Mortgage" → house), else a tag;
 *  - color: from its `sort_order`, so neighbouring columns differ.
 *
 * A derived color moves if the categories are reordered; a picked one never
 * does. Picking pins it.
 *
 * Identity is never color alone: a category's color always travels with its
 * name, and usually its icon. Sixteen hues cannot all be told apart (the
 * chart palette in `globals.css` has sixteen), and they don't need to be.
 */

/** Keys into the `--chart-cat-N` palette in `globals.css`. Stored as-is in `finance_categories.color`. */
export const CATEGORY_COLOR_KEYS = [
  'cat-1',
  'cat-2',
  'cat-3',
  'cat-4',
  'cat-5',
  'cat-6',
  'cat-7',
  'cat-8',
  'cat-9',
  'cat-10',
  'cat-11',
  'cat-12',
  'cat-13',
  'cat-14',
  'cat-15',
  'cat-16',
] as const;

export type CategoryColorKey = (typeof CATEGORY_COLOR_KEYS)[number];

/**
 * Icon keys, stored as-is in `finance_categories.icon`. Each maps to one
 * Lucide icon in `components/finance/category-icon.tsx`; this module stays
 * free of React so the server can resolve and validate them.
 */
export const CATEGORY_ICON_KEYS = [
  'house',
  'car',
  'fuel',
  'bus',
  'plane',
  'utensils',
  'coffee',
  'cart',
  'shopping-bag',
  'shirt',
  'package',
  'smartphone',
  'wifi',
  'tv',
  'zap',
  'receipt',
  'shield',
  'heart-pulse',
  'dumbbell',
  'scissors',
  'heart-handshake',
  'gift',
  'graduation-cap',
  'book',
  'gamepad',
  'music',
  'film',
  'sparkles',
  'paw',
  'baby',
  'wrench',
  'briefcase',
  'banknote',
  'trending-up',
  'piggy-bank',
  'landmark',
  'tag',
  'ellipsis',
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export interface CategoryAppearance {
  readonly colorKey: CategoryColorKey;
  /** A CSS color, `var(--color-chart-cat-N)` — themed for light and dark. */
  readonly color: string;
  readonly icon: CategoryIconKey;
}

/** For the "Uncategorized" bucket and the "Other" roll-ups: deliberately colorless. */
export const NEUTRAL_APPEARANCE = {
  colorKey: 'cat-16',
  color: 'var(--color-muted-foreground)',
  icon: 'ellipsis',
} as const satisfies CategoryAppearance;

const COLOR_KEY_SET: ReadonlySet<string> = new Set(CATEGORY_COLOR_KEYS);
const ICON_KEY_SET: ReadonlySet<string> = new Set(CATEGORY_ICON_KEYS);

export function isCategoryColorKey(value: string): value is CategoryColorKey {
  return COLOR_KEY_SET.has(value);
}

export function isCategoryIconKey(value: string): value is CategoryIconKey {
  return ICON_KEY_SET.has(value);
}

export function colorVar(key: CategoryColorKey): string {
  return `var(--color-chart-${key})`;
}

/**
 * Name words → icon. A word matches a keyword when it equals it, or — for
 * keywords of four letters or more — starts with it ("groceries" ← "grocer").
 * Short keywords must match a whole word, so "ai" never fires inside "repair".
 * First match wins, so more specific rows come first.
 */
const ICON_KEYWORDS: readonly (readonly [CategoryIconKey, readonly string[]])[] = [
  ['house', ['mortgage', 'rent', 'home', 'house', 'housing', 'hoa']],
  ['fuel', ['gas', 'fuel', 'petrol']],
  ['car', ['car', 'cars', 'auto', 'vehicle', 'parking', 'toll', 'tolls']],
  ['bus', ['transit', 'uber', 'lyft', 'taxi', 'train', 'commute']],
  ['plane', ['travel', 'flight', 'flights', 'vacation', 'trip', 'hotel']],
  ['coffee', ['coffee', 'cafe']],
  ['cart', ['grocer', 'groceries', 'supermarket']],
  ['utensils', ['food', 'dining', 'restaurant', 'eat', 'eating', 'takeout', 'lunch', 'dinner']],
  ['package', ['amazon', 'package', 'delivery']],
  ['shirt', ['clothes', 'clothing', 'apparel']],
  ['shopping-bag', ['shopping', 'shop', 'store']],
  ['smartphone', ['apple', 'phone', 'mobile', 'cell']],
  ['wifi', ['internet', 'wifi']],
  ['tv', ['tv', 'streaming', 'netflix', 'subscription', 'subscriptions']],
  ['zap', ['utilities', 'utility', 'electric', 'electricity', 'power', 'water']],
  ['shield', ['insurance']],
  ['receipt', ['bills', 'bill', 'tax', 'taxes', 'fees', 'fee']],
  ['heart-pulse', ['health', 'medical', 'doctor', 'pharmacy', 'dental', 'hospital']],
  ['dumbbell', ['gym', 'fitness', 'kickboxing', 'boxing', 'yoga', 'sport', 'sports']],
  ['scissors', ['haircut', 'hair', 'salon', 'barber', 'beauty']],
  ['heart-handshake', ['charity', 'donation', 'donations', 'giving', 'church', 'zakat']],
  ['gift', ['gift', 'gifts']],
  ['graduation-cap', ['education', 'school', 'tuition', 'course', 'courses']],
  ['book', ['books', 'book', 'reading']],
  ['gamepad', ['gaming', 'games', 'game', 'playstation', 'xbox', 'steam']],
  ['music', ['music', 'spotify']],
  ['film', ['movie', 'movies', 'cinema', 'entertainment']],
  ['sparkles', ['ai']],
  ['paw', ['pet', 'pets', 'dog', 'cat', 'vet']],
  ['baby', ['baby', 'kids', 'child', 'childcare']],
  ['wrench', ['repair', 'repairs', 'maintenance']],
  ['briefcase', ['work', 'business', 'office']],
  ['banknote', ['paycheck', 'salary', 'income', 'wages']],
  ['trending-up', ['stock', 'stocks', 'invest', 'investment', 'investments', 'crypto', 'brokerage']],
  ['piggy-bank', ['savings', 'saving']],
  ['landmark', ['bank', 'loan', 'loans', 'interest']],
  ['ellipsis', ['other', 'misc', 'miscellaneous']],
];

function matchesKeyword(word: string, keyword: string): boolean {
  return keyword.length >= 4 ? word.startsWith(keyword) : word === keyword;
}

/** The icon a name suggests, or `tag` when nothing in it is recognised. */
export function defaultIconFor(name: string): CategoryIconKey {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const [icon, keywords] of ICON_KEYWORDS) {
    if (words.some((word) => keywords.some((keyword) => matchesKeyword(word, keyword)))) {
      return icon;
    }
  }
  return 'tag';
}

export interface AppearanceSource {
  readonly name: string;
  readonly sortOrder?: number;
  readonly icon?: string | null;
  readonly color?: string | null;
}

/** The owner's pick where there is a valid one; the derived default otherwise. */
export function resolveCategoryAppearance(category: AppearanceSource): CategoryAppearance {
  const colorKey: CategoryColorKey =
    category.color && isCategoryColorKey(category.color)
      ? category.color
      : CATEGORY_COLOR_KEYS[Math.abs(category.sortOrder ?? 0) % CATEGORY_COLOR_KEYS.length]!;
  const icon: CategoryIconKey =
    category.icon && isCategoryIconKey(category.icon) ? category.icon : defaultIconFor(category.name);
  return { colorKey, color: colorVar(colorKey), icon };
}

/** `categoryId → appearance` for every category given, for screens that only carry ids. */
export function categoryAppearanceMap(
  categories: readonly (AppearanceSource & { readonly id: string })[],
): Record<string, CategoryAppearance> {
  return Object.fromEntries(
    categories.map((category) => [category.id, resolveCategoryAppearance(category)]),
  );
}
