/**
 * How scenario coverage moved over the last 7, 30 and 90 days, from the coverage history: one
 * point per day, and per window the change in percentage points, the covered and owed counts
 * before and after, and a note saying which of them moved. Rules: docs/reporting.md, Coverage.
 */
import type { CoverageHistoryEntry } from './history';

export const WINDOWS = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOWS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (entry: CoverageHistoryEntry) => entry.date.slice(0, 10);
const timeOf = (entry: CoverageHistoryEntry) => Date.parse(dayOf(entry));

/** The last entry of each date, oldest first. Manual runs can measure more than once a day. */
export function dailyPoints(entries: CoverageHistoryEntry[]): CoverageHistoryEntry[] {
  const byDay = new Map<string, CoverageHistoryEntry>();
  for (const entry of entries) byDay.set(dayOf(entry), entry);
  return [...byDay.values()].sort((a, b) => timeOf(a) - timeOf(b));
}

export interface Counts {
  from: number;
  to: number;
  /**
   * The day `from` was taken on when it isn't the window's baseline day, because that day was
   * measured before the count was recorded; null when it is the baseline day. Equal to today's
   * date when today is the first day with the count, so `from` and `to` are the same measurement.
   */
  since: string | null;
}

export interface WindowChange {
  days: WindowDays;
  from: CoverageHistoryEntry;
  to: CoverageHistoryEntry;
  /** True when the history doesn't reach back `days`, so `from` is the oldest day. */
  sinceFirst: boolean;
  /** Percentage points between the two rounded percents; null when either percent is null. */
  pts: number | null;
  /**
   * Scenarios covered and owed. Taken from the baseline day, or, when that day was measured before
   * the counts were recorded, from the first later day that has them (`since`). Null when today
   * lacks them.
   */
  covered: Counts | null;
  owed: Counts | null;
  /** Tests in the suite, as `playwright test --list` counts them; found the same way as `covered`. */
  tests: Counts | null;
  /** What moved, from the scenario counts; null when they're unknown or only today has them. */
  note: string | null;
}

/**
 * A count before and after: from `daily[fromIndex]`, or the first later day that has the count,
 * to `to`. Null when `to` lacks it. History written before a count was recorded never gets it, so
 * without this a window reaching back to such a day would show nothing until it slid past it.
 */
function countsFrom(daily: CoverageHistoryEntry[], fromIndex: number, to: CoverageHistoryEntry, read: (entry: CoverageHistoryEntry) => number | undefined): Counts | null {
  const toValue = read(to);
  if (toValue === undefined) return null;
  const base = daily.slice(fromIndex).find((entry) => read(entry) !== undefined) ?? to;
  const fromValue = read(base) ?? toValue;
  return { from: fromValue, to: toValue, since: base === daily[fromIndex] ? null : dayOf(base) };
}

function noteFor(covered: Counts, owed: Counts): string {
  const dCovered = covered.to - covered.from;
  const dOwed = owed.to - owed.from;
  if (dCovered === 0 && dOwed === 0) return 'no change';
  const coveredPart = dCovered > 0 ? 'more scenarios tested' : 'fewer scenarios tested';
  const owedPart = dOwed > 0 ? 'catalog grew' : 'rows retired';
  if (dOwed === 0) return dCovered > 0 ? coveredPart : 'fewer scenarios tested (tests skipped, removed or blocked)';
  if (dCovered === 0) return owedPart;
  return `${coveredPart}; ${owedPart}`;
}

/**
 * Today (the newest day) against the newest day at least `days` earlier, or against the oldest
 * day when the history is shorter. Null when there is no day before today.
 */
export function windowChange(daily: CoverageHistoryEntry[], days: WindowDays): WindowChange | null {
  const to = daily.at(-1);
  const oldest = daily[0];
  if (to === undefined || oldest === undefined || oldest === to) return null;
  const cutoff = timeOf(to) - days * DAY_MS;
  const reaching = daily.filter((entry) => timeOf(entry) <= cutoff).at(-1);
  const from = reaching ?? oldest;
  // From the rounded percents, so the change always matches the two figures a reader sees.
  const pts = from.scenarios === null || to.scenarios === null ? null : Math.round(to.scenarios * 100) - Math.round(from.scenarios * 100);
  const fromIndex = daily.indexOf(from);
  // Covered and owed are always recorded together, so they share a baseline day.
  const covered = countsFrom(daily, fromIndex, to, (entry) => (entry.scenariosOwed === undefined ? undefined : entry.scenariosCovered));
  const owed = countsFrom(daily, fromIndex, to, (entry) => (entry.scenariosCovered === undefined ? undefined : entry.scenariosOwed));
  const comparable = covered !== null && owed !== null && covered.since !== dayOf(to);
  return {
    days, from, to, sinceFirst: reaching === undefined, pts, covered, owed,
    tests: countsFrom(daily, fromIndex, to, (entry) => entry.tests),
    note: comparable ? noteFor(covered, owed) : null,
  };
}

/** The days within the last `days` of the newest one, oldest first: one view of the graph. */
export function lastDays(daily: CoverageHistoryEntry[], days: WindowDays): CoverageHistoryEntry[] {
  const newest = daily.at(-1);
  if (newest === undefined) return [];
  const cutoff = timeOf(newest) - days * DAY_MS;
  return daily.filter((entry) => timeOf(entry) >= cutoff);
}
