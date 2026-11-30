import { MONTH_ABBREVIATIONS } from '@/server/finance/grid';
import { cents, format } from '@/server/finance/money';

const WIDTH = 72;
const HEIGHT = 22;
const PAD = 3;

/**
 * A tiny Jan→Dec line for one grid column (owner request, 2026-11-30) — the
 * trend you would otherwise read by scanning twelve numbers down the column.
 * Plain SVG: twenty of these render at once, and Recharts would be twenty
 * chart instances for a line with no axes.
 *
 * The scale includes zero, so a month at $0 sits on the floor rather than a
 * small month looking empty. The dot marks the most recent month. The figures
 * are in the `<title>` (hover) and the accessible name; the line itself never
 * carries a number the grid above doesn't already print.
 */
export function Sparkline({
  values,
  color,
  label,
}: {
  /** One value per month from January, display-signed, already in cents. */
  readonly values: readonly number[];
  readonly color: string;
  readonly label: string;
}): React.ReactElement | null {
  if (values.length < 2) return null;

  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const step = (WIDTH - PAD * 2) / (values.length - 1);
  const points = values.map((value, index) => ({
    x: PAD + index * step,
    y: PAD + (HEIGHT - PAD * 2) * (1 - (value - min) / span),
  }));
  const last = points.at(-1)!;
  const zeroY = PAD + (HEIGHT - PAD * 2) * (1 - (0 - min) / span);
  const summary = values
    .map((value, index) => `${MONTH_ABBREVIATIONS[index] ?? ''} ${format(cents(value), { signed: true })}`)
    .join(', ');

  return (
    <svg
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`${label} by month: ${summary}`}
      className="ml-auto block overflow-visible"
    >
      <title>{summary}</title>
      {min < 0 ? (
        <line x1={PAD} x2={WIDTH - PAD} y1={zeroY} y2={zeroY} stroke="var(--color-border)" strokeWidth={1} />
      ) : null}
      <polyline
        points={points.map((point) => `${point.x},${point.y}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last.x} cy={last.y} r={2.25} fill={color} />
    </svg>
  );
}
