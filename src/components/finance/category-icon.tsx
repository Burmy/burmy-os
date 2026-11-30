import {
  Baby,
  Banknote,
  Book,
  Briefcase,
  Bus,
  Car,
  Coffee,
  Dumbbell,
  Ellipsis,
  Film,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  House,
  Landmark,
  type LucideIcon,
  Music,
  Package,
  PawPrint,
  PiggyBank,
  Plane,
  Receipt,
  Scissors,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Tv,
  Utensils,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import type { CategoryAppearance, CategoryIconKey } from '@/server/finance/category-appearance';

/** Every key in `CATEGORY_ICON_KEYS` → its Lucide icon. A missing key is a type error. */
export const CATEGORY_ICONS: Readonly<Record<CategoryIconKey, LucideIcon>> = {
  house: House,
  car: Car,
  fuel: Fuel,
  bus: Bus,
  plane: Plane,
  utensils: Utensils,
  coffee: Coffee,
  cart: ShoppingCart,
  'shopping-bag': ShoppingBag,
  shirt: Shirt,
  package: Package,
  smartphone: Smartphone,
  wifi: Wifi,
  tv: Tv,
  zap: Zap,
  receipt: Receipt,
  shield: Shield,
  'heart-pulse': HeartPulse,
  dumbbell: Dumbbell,
  scissors: Scissors,
  'heart-handshake': HeartHandshake,
  gift: Gift,
  'graduation-cap': GraduationCap,
  book: Book,
  gamepad: Gamepad2,
  music: Music,
  film: Film,
  sparkles: Sparkles,
  paw: PawPrint,
  baby: Baby,
  wrench: Wrench,
  briefcase: Briefcase,
  banknote: Banknote,
  'trending-up': TrendingUp,
  'piggy-bank': PiggyBank,
  landmark: Landmark,
  tag: Tag,
  ellipsis: Ellipsis,
};

/**
 * A category's icon on a soft tile of its own color. Decorative: the
 * category's name is always printed beside it, so it is hidden from
 * assistive technology rather than given a second, redundant label.
 */
export function CategoryIcon({
  appearance,
  size = 'sm',
  className,
}: {
  readonly appearance: CategoryAppearance;
  readonly size?: 'xs' | 'sm' | 'md';
  readonly className?: string;
}): React.ReactElement {
  const Icon = CATEGORY_ICONS[appearance.icon];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md',
        size === 'xs' && 'size-4 rounded-sm',
        size === 'sm' && 'size-5',
        size === 'md' && 'size-7',
        className,
      )}
      // The tile is the category color at low strength and the glyph is the
      // color itself: legible in both themes without a second palette.
      style={{
        color: appearance.color,
        backgroundColor: `color-mix(in oklab, ${appearance.color} 16%, transparent)`,
      }}
    >
      <Icon
        className={cn(size === 'xs' && 'size-3', size === 'sm' && 'size-3.5', size === 'md' && 'size-4')}
      />
    </span>
  );
}
