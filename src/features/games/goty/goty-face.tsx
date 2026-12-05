import { cn } from '@/lib/utils';

/**
 * The Game of the Year card face: a gold card with the cover art set into a
 * window, and the year engraved in a band along the bottom — the way a
 * trading card carries its name strip (owner, 2026-12-04, fourth pass).
 *
 * Worn by the card on `/games/goty` and, `slim`, by the winner's library
 * cover, so the two are recognisably the same object. It renders INSIDE a
 * `FoilCard`, so the gold tilts with the art and the foil glides over both.
 * Must sit inside a `.goty-sized` element, whose width every measurement here
 * scales from. The look lives in `globals.css` (`.goty-face`, `.goty-window`,
 * `.goty-band`); see the comment there for what the earlier passes got wrong.
 */
export function GotyFace({
  year,
  slim = false,
  children,
}: {
  readonly year: number;
  /** The library's thin edge and smaller band. */
  readonly slim?: boolean;
  /** The cover art — filled into the window. */
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <span className={cn('goty-face', slim && 'goty-face--slim')}>
      <span className="goty-window">{children}</span>
      <span aria-hidden className="goty-band">
        <span>GOTY {year}</span>
      </span>
    </span>
  );
}
