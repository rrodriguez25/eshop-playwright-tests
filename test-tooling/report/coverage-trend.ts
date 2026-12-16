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
}

export interface WindowChange {
  days: WindowDays;
  from: CoverageHistoryEntry;
  to: CoverageHistoryEntry;
  /** True when the history doesn't reach back `days`, so `from` is the oldest day. */
  sinceFirst: boolean;
  /** Percentage points between the two rounded percents; null when either percent is null. */
  pts: number | null;
  /** Null when either entry was written before the counts were recorded. */
  covered: Counts | null;
  owed: Counts | null;
  /** UI and API tests in the suite; null when either entry lacks the count. */
  tests: Counts | null;
  /** What moved, from the two counts; null when they're unknown. */
  note: string | null;
}

function counts(from: number | undefined, to: number | undefined): Counts | null {
  return from === undefined || to === undefined ? null : { from, to };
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
  const covered = counts(from.scenariosCovered, to.scenariosCovered);
  const owed = counts(from.scenariosOwed, to.scenariosOwed);
  return {
    days, from, to, sinceFirst: reaching === undefined, pts, covered, owed, tests: counts(from.tests, to.tests),
    note: covered === null || owed === null ? null : noteFor(covered, owed),
  };
}

/** The days within the last `days` of the newest one, oldest first: one view of the graph. */
export function lastDays(daily: CoverageHistoryEntry[], days: WindowDays): CoverageHistoryEntry[] {
  const newest = daily.at(-1);
  if (newest === undefined) return [];
  const cutoff = timeOf(newest) - days * DAY_MS;
  return daily.filter((entry) => timeOf(entry) >= cutoff);
}
