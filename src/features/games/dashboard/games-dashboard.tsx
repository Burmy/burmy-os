import { Section } from '@/components/ui/section';
import { StatCard } from '@/components/ui/stat-card';
import { StatCardGrid } from '@/components/ui/stat-card-grid';
import { formatHours, hours } from '@/server/games/hours';
import { formatPriceCents } from '@/server/games/money';
import type { GameDlcRow } from '@/server/games/dlc';
import type { PlayYearRow } from '@/server/games/play-years';
import {
  type GameStatRow,
  type YearFigures,
  buildBreakdowns,
  buildFinancialSummary,
  buildLeaderboard,
  buildLibrarySummary,
  buildTrophyTotals,
  buildYearComparison,
  buildYearlyBreakdown,
  findCallouts,
  yearFigures,
} from '@/server/games/stats';
import { BreakdownSection, ChartBlock } from './breakdown-section';
import { PerYearChart, type PerYearPoint } from './charts/per-year-chart';
import { TopGames } from './top-games';
import { YearlyBreakdownTable } from './yearly-breakdown-table';

/**
 * Sections inside a dashboard sit 20px apart — the same distance as the gap
 * BETWEEN cards in a `StatCardGrid`, so the whole page runs on one spacing
 * value instead of switching at every section boundary.
 *
 * The page-level rhythm ABOVE this (title -> filter row -> content) stays 32px.
 * That belongs to the shared page contract (`PageHeader`/`FilterBar`), not to
 * either dashboard, and separating a page's chrome from its content is a
 * different job from separating two blocks of that content.
 */
const SECTION_STACK = 'space-y-5';

/**
 * The Stats page, top to bottom (owner, 2026-12-04):
 *
 *   1. ALL TIME — four lifetime cards, no arrows. Platinums, completion, cost
 *      per hour and the averages ride in their hints.
 *   2. THIS YEAR — the year table's own row as four cards (Started, Played,
 *      Hours, Trophies), each against ALL of last year. The old single row
 *      put "168 games ↑4 vs 2025" on one card: a lifetime figure beside an
 *      arrow about this year's starts. Splitting the rows makes every arrow
 *      compare like with like.
 *   3. Trends — four per-year bar charts, two to a row.
 *   4. Year by year — every number opens the games behind it.
 *   5. Breakdown — platforms, ownership, genres, ratings; games or hours.
 *   6. The four leaderboards and the four fact tiles.
 *
 * Card rows are bare — no `Section` box — because each `StatCard` is its own
 * surface; a box around them double-boxes the same information. Tables and
 * charts get one `Section` each, since they have no surface of their own.
 */
export function GamesDashboard({
  rows,
  playYears,
  dlc,
  currentYear,
}: {
  readonly rows: readonly GameStatRow[];
  readonly playYears: readonly PlayYearRow[];
  /** Every DLC row of the owner's; the builders add each one onto its game. See `dlc.ts`. */
  readonly dlc: readonly GameDlcRow[];
  readonly currentYear: number;
}): React.ReactElement {
  const summary = buildLibrarySummary(rows, dlc);
  const trophies = buildTrophyTotals(rows, dlc);
  const financial = buildFinancialSummary(rows, dlc);
  const yearly = buildYearlyBreakdown(rows, playYears, dlc);
  const callouts = findCallouts(rows, dlc, yearly.rows);
  const breakdowns = buildBreakdowns(rows, dlc);

  // This year against last year. Games record a YEAR, never a date, so there
  // is no "2025 at the same point" to compare with — the arrow says "vs all
  // of 2025" instead, and the owner reads it knowing the year isn't done.
  // With no row for last year there is nothing honest to compare against, and
  // every card simply has no arrow.
  const years = buildYearComparison(rows, dlc, yearly.rows, currentYear);
  const trend = (value: (row: (typeof yearly.rows)[number]) => number): PerYearPoint[] =>
    yearly.rows.map((row) => ({ year: row.year, value: value(row) }));
  // Spend by year comes from `yearFigures`, the same figure — and the same
  // first-played-year approximation — the year comparison already uses.
  const spendPoints = yearly.rows.map((row) => ({
    year: row.year,
    value: yearFigures(rows, dlc, yearly.rows, row.year).spendCents,
  }));
  const vs = (
    pick: (figures: YearFiguresLike) => number,
    format: (magnitude: number) => string,
  ): { comparison?: React.ReactNode } =>
    years.previous === null
      ? {}
      : {
          comparison: (
            <VsLastYear
              now={pick(years.current)}
              then={pick(years.previous)}
              year={years.previous.year}
              format={format}
            />
          ),
        };

  const qualityHintParts: string[] = [];
  if (summary.averageRating !== null)
    qualityHintParts.push(`${summary.averageRating.toFixed(1)}★ avg rating`);
  if (summary.averageMetacritic !== null)
    qualityHintParts.push(`${summary.averageMetacritic.toFixed(0)} avg Metacritic`);
  const qualityHint = qualityHintParts.length === 0 ? undefined : qualityHintParts.join(' · ');

  const avgPlaytimeHint =
    summary.averageHoursTenthsPerGame === null
      ? undefined
      : `${formatHours(hours(Math.round(summary.averageHoursTenthsPerGame)))} avg per game`;

  const spendHintParts: string[] = [];
  if (financial.costPerHourCents !== null)
    spendHintParts.push(`${formatPriceCents(financial.costPerHourCents)}/hr`);
  if (financial.averagePriceCents !== null)
    spendHintParts.push(`${formatPriceCents(financial.averagePriceCents)} avg per game`);
  const spendHint = spendHintParts.length === 0 ? undefined : spendHintParts.join(' · ');

  const formatTenths = (tenths: number): string => formatHours(hours(tenths));
  const formatCount = (count: number): string => count.toLocaleString('en-US');

  return (
    <div className={SECTION_STACK}>
      <CardGroup title="All time">
        <StatCardGrid>
          <StatCard
            label="Games"
            value={formatCount(summary.totalGames)}
            {...(qualityHint === undefined ? {} : { hint: qualityHint })}
          />
          <StatCard
            label="Hours played"
            value={formatTenths(summary.totalHoursTenths)}
            {...(avgPlaytimeHint === undefined ? {} : { hint: avgPlaytimeHint })}
          />
          {/* From the hand-entered earned/total counts on each game — the same
              numbers the year table and "Most trophies" read. */}
          <StatCard
            label="Trophies earned"
            value={formatCount(trophies.earned)}
            hint={trophyHint(trophies, summary.platinumCount)}
          />
          <StatCard
            label="Total spend"
            value={formatPriceCents(financial.totalSpendCents)}
            {...(spendHint === undefined ? {} : { hint: spendHint })}
          />
        </StatCardGrid>
      </CardGroup>

      <CardGroup title={String(currentYear)} note="in progress">
        <StatCardGrid>
          <StatCard
            label="Started"
            value={formatCount(years.current.started)}
            {...vs((y) => y.started, formatCount)}
            hint="first played this year"
          />
          <StatCard
            label="Played"
            value={formatCount(years.current.played)}
            {...vs((y) => y.played, formatCount)}
            hint="with hours this year, incl. older games"
          />
          <StatCard
            label="Hours"
            value={formatTenths(years.current.hoursTenths)}
            {...vs((y) => y.hoursTenths, formatTenths)}
          />
          <StatCard
            label="Trophies"
            value={formatCount(years.current.trophies)}
            {...vs((y) => y.trophies, formatCount)}
          />
        </StatCardGrid>
      </CardGroup>

      <Section title="Trends">
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
          <ChartBlock label="Games started per year">
            <PerYearChart
              points={trend((row) => row.startedCount)}
              metric="started"
              currentYear={currentYear}
            />
          </ChartBlock>
          <ChartBlock label="Hours per year">
            <PerYearChart
              points={trend((row) => row.hoursTenths)}
              metric="hours"
              currentYear={currentYear}
            />
          </ChartBlock>
          <ChartBlock label="Trophies per year">
            <PerYearChart
              points={trend((row) => row.achievements)}
              metric="trophies"
              currentYear={currentYear}
            />
          </ChartBlock>
          <ChartBlock label="Spend per year" hint="by the year each game was first played">
            <PerYearChart points={spendPoints} metric="spend" currentYear={currentYear} />
          </ChartBlock>
        </div>
      </Section>

      <Section
        title="Year by year"
        description="Click any number to see the games behind it. Computed from your library, never stored."
      >
        <YearlyBreakdownTable
          rows={yearly.rows}
          unattributedTenths={yearly.unattributedTenths}
          noYear={yearly.noYear}
          currentYear={currentYear}
          games={rows}
          playYears={playYears}
          dlc={dlc}
        />
      </Section>

      <BreakdownSection breakdowns={breakdowns} />

      <div className="grid gap-5 lg:grid-cols-2">
        <TopGames
          title="Most played"
          hint="By total hours"
          metric="hours"
          entries={buildLeaderboard(rows, dlc, 'hours', 3)}
        />
        <TopGames
          title="Highest rated"
          hint="Your own rating"
          metric="rating"
          entries={buildLeaderboard(rows, dlc, 'rating', 3)}
        />
        <TopGames
          title="Most trophies"
          hint="Achievements earned"
          metric="trophies"
          entries={buildLeaderboard(rows, dlc, 'trophies', 3)}
        />
        <TopGames
          title="Best value"
          hint="Lowest cost per hour played"
          metric="costPerHour"
          entries={buildLeaderboard(rows, dlc, 'costPerHour', 3)}
        />
      </div>

      {/* Names, not numbers, so a smaller value size: "FromSoftware, Inc." at
          the headline size clipped on a normal window. */}
      <StatCardGrid>
        <StatCard
          label="Most-played developer"
          value={callouts.topDeveloper?.name ?? '—'}
          valueClassName="text-2xl leading-tight"
          {...(callouts.topDeveloper === null
            ? {}
            : { hint: formatTenths(callouts.topDeveloper.hoursTenths) })}
        />
        <StatCard
          label="Best year"
          value={callouts.bestYear === null ? '—' : String(callouts.bestYear.year)}
          valueClassName="text-2xl leading-tight"
          {...(callouts.bestYear === null
            ? {}
            : { hint: formatTenths(callouts.bestYear.hoursTenths) })}
        />
        <StatCard
          label="Most-played genre"
          value={callouts.topGenre?.name ?? '—'}
          valueClassName="text-2xl leading-tight"
          {...(callouts.topGenre === null
            ? {}
            : { hint: formatTenths(callouts.topGenre.hoursTenths) })}
        />
        <StatCard
          label="Priciest game"
          value={callouts.priciestGame?.title ?? '—'}
          valueClassName="text-2xl leading-tight"
          {...(callouts.priciestGame === null
            ? {}
            : { hint: formatPriceCents(callouts.priciestGame.priceCents) })}
        />
      </StatCardGrid>
    </div>
  );
}

/** A labelled row of cards — the label is the only thing separating "All time" from "2026". */
function CardGroup({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <section>
      <h2 className="font-display mb-3 text-base font-medium">
        {title}
        {note === undefined ? null : (
          <span className="text-muted-foreground ml-2 font-sans text-xs font-normal">{note}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

/** The figures `vs()` can pick from — `YearFigures` minus its year. */
type YearFiguresLike = Omit<YearFigures, 'year'>;

/**
 * The arrow line under a this-year card — "↓ 147.3h (28%) vs all of 2025":
 * the change from last year to this one, with the hobby's own colour rule
 * (owner, 2026-10-19): more is green, less is red, no change is grey. More of
 * anything — hours, trophies — is the hobby being enjoyed.
 *
 * "all of" because the year on the card is always the CURRENT one, still in
 * progress, while last year is complete. The percentage is of last year's
 * figure and is left out when that was zero — "↑ 2" rather than a division
 * by nothing.
 */
function VsLastYear({
  now,
  then,
  year,
  format,
}: {
  readonly now: number;
  readonly then: number;
  readonly year: number;
  readonly format: (magnitude: number) => string;
}): React.ReactElement {
  const delta = now - then;
  const tone =
    delta > 0
      ? 'text-[var(--chart-income)]'
      : delta < 0
        ? 'text-destructive'
        : 'text-muted-foreground';
  const arrow = delta > 0 ? '↑' : delta < 0 ? '↓' : '→';
  const percent = then === 0 ? null : Math.round((Math.abs(delta) / then) * 100);
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${tone}`}>
      <span aria-hidden="true">{arrow}</span>
      <span className="tabular">
        {format(Math.abs(delta))}
        {percent === null ? '' : ` (${percent}%)`}
      </span>
      <span className="text-muted-foreground font-normal">vs all of {year}</span>
    </span>
  );
}

function trophyHint(trophies: ReturnType<typeof buildTrophyTotals>, platinums: number): string {
  const parts: string[] = [];
  if (trophies.total !== null && trophies.total > 0) {
    const completion = ((trophies.earned / trophies.total) * 100).toFixed(1);
    parts.push(`${completion}% of ${trophies.total.toLocaleString('en-US')}`);
  }
  parts.push(`${platinums} platinum${platinums === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
