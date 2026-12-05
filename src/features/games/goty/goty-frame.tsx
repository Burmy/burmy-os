/**
 * The Game of the Year card's bevelled gold frame and its "GOTY 2025" plaque —
 * worn by the card on `/games/goty` and by the winner's library cover, so the
 * two are recognisably the same object (owner, 2026-12-04). Placed INSIDE a
 * `FoilCard` so it tilts with the art. The look lives in `globals.css`
 * (`.goty-frame`, `.goty-bevel`, `.goty-plaque`); see the comment there.
 *
 * Decorative: the button around it carries the accessible name.
 */
export function GotyFrame({ year }: { readonly year: number }): React.ReactElement {
  return (
    <>
      <span aria-hidden className="goty-frame" />
      <span aria-hidden className="goty-bevel" />
      <span aria-hidden className="goty-plaque">
        <span>GOTY {year}</span>
      </span>
    </>
  );
}
