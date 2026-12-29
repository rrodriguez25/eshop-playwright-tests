/**
 * The report site's history files: one JSON object per line, newest last, kept to the last
 * HISTORY_LIMIT lines. A line that can't be read (a run killed mid-write, a bad rebase) is skipped,
 * never fatal: a publish must not fail on old history.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isRecord } from '../json';
import type { RunCounts } from './verdict';

export const HISTORY_LIMIT = 100;

export interface SummaryHistoryEntry {
  runId: string;
  runUrl: string;
  date: string;
  commit: string;
  verdict: 'READY' | 'BLOCKED';
  /** Regression health: present known bugs count as failures. */
  health: number;
  counts: RunCounts;
  durationMs: number;
  /** Titles Allure marked flaky in this run, whatever their status. */
  flakyTests: string[];
  /**
   * The run's folder on the site (`runs/<date>-…`), for its summary link. Absent in entries
   * written before it was recorded.
   */
  runFolder?: string;
  /** Per area (module id or `suite`): tests passed and failed. */
  areas: Record<string, { passed: number; failed: number }>;
}

/**
 * A Regression on main that came out INCOMPLETE, in `incomplete-runs.jsonl`. Kept apart from the
 * summary history so it lists the run on the Regression runs page without reaching the trend,
 * latest, the badge or the flaky counts.
 */
export interface IncompleteRunEntry {
  runId: string;
  runUrl: string;
  date: string;
  commit: string;
  /** Why the run was INCOMPLETE, as its summary's banner says. */
  reasons: string[];
  counts: RunCounts;
  durationMs: number;
  runFolder: string;
}

export function isIncompleteRunEntry(value: unknown): value is IncompleteRunEntry {
  return isRecord(value) && typeof value.runId === 'string' && typeof value.runUrl === 'string'
    && typeof value.date === 'string' && typeof value.commit === 'string'
    && Array.isArray(value.reasons) && value.reasons.every((reason) => typeof reason === 'string')
    && toRunCounts(value.counts) !== null && typeof value.durationMs === 'number' && typeof value.runFolder === 'string';
}

export interface CoverageHistoryEntry {
  date: string;
  commit: string;
  screens: number | null;
  endpoints: number | null;
  scenarios: number | null;
  ui: number | null;
  api: number | null;
  /** Scenario obligations covered and owed. Absent in entries written before they were recorded. */
  scenariosCovered?: number;
  scenariosOwed?: number;
  /**
   * Tests in the suite when measured, as `playwright test --list` counts them (every project).
   * Absent in entries written before it was recorded.
   */
  tests?: number;
}

/** Coverage history is kept by date, so every window has data however many runs measured it, with room for longer windows. */
export const COVERAGE_HISTORY_DAYS = 120;

const isNumberOrNull = (value: unknown) => value === null || typeof value === 'number';
const isNumberOrAbsent = (value: unknown) => value === undefined || typeof value === 'number';

const isCount = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const COUNT_KEYS = ['total', 'passed', 'failed', 'knownBugs', 'flaky', 'skipped'] as const;

function toRunCounts(value: unknown): RunCounts | null {
  if (!isRecord(value) || !COUNT_KEYS.every((key) => isCount(value[key]))) return null;
  const count = (key: (typeof COUNT_KEYS)[number]) => Number(value[key]);
  return {
    total: count('total'), passed: count('passed'), failed: count('failed'),
    knownBugs: count('knownBugs'), flaky: count('flaky'), skipped: count('skipped'),
  };
}

/**
 * A summary history line as an entry, or null when it can't be read. Lines written before merge
 * readiness (`GO`/`NO-GO` with a `passRate`) are converted from their counts: health is
 * passed / (passed + failed + knownBugs), and the run was BLOCKED if any test failed.
 */
export function toSummaryHistoryEntry(value: unknown): SummaryHistoryEntry | null {
  if (!isRecord(value)) return null;
  const counts = toRunCounts(value.counts);
  const { runId, runUrl, date, commit, durationMs, flakyTests, areas } = value;
  if (counts === null || typeof runId !== 'string' || typeof date !== 'string' || typeof commit !== 'string'
    || typeof durationMs !== 'number' || !Array.isArray(flakyTests) || !isRecord(areas)) return null;
  const base = {
    runId, runUrl: typeof runUrl === 'string' ? runUrl : '', date, commit, counts, durationMs,
    ...(typeof value.runFolder === 'string' ? { runFolder: value.runFolder } : {}),
    flakyTests: flakyTests.filter((title): title is string => typeof title === 'string'),
    areas: Object.fromEntries(Object.entries(areas).flatMap(([area, tally]) =>
      isRecord(tally) && isCount(tally.passed) && isCount(tally.failed) ? [[area, { passed: Number(tally.passed), failed: Number(tally.failed) }]] : [])),
  };
  if ((value.verdict === 'READY' || value.verdict === 'BLOCKED') && typeof value.health === 'number') {
    return { ...base, verdict: value.verdict, health: value.health };
  }
  if ((value.verdict === 'GO' || value.verdict === 'NO-GO') && typeof value.passRate === 'number') {
    const measured = counts.passed + counts.failed + counts.knownBugs;
    if (measured === 0) return null;
    return { ...base, verdict: counts.failed === 0 ? 'READY' : 'BLOCKED', health: counts.passed / measured };
  }
  return null;
}

/** The summary history, old lines converted; a line that can't be read is skipped and counted. */
export function readSummaryHistory(file: string): { entries: SummaryHistoryEntry[]; skipped: number } {
  const entries: SummaryHistoryEntry[] = [];
  let skipped = 0;
  for (const line of lines(file)) {
    let entry: SummaryHistoryEntry | null = null;
    try {
      entry = toSummaryHistoryEntry(JSON.parse(line));
    } catch {
      entry = null;
    }
    if (entry === null) skipped += 1;
    else entries.push(entry);
  }
  return { entries, skipped };
}

export function isCoverageHistoryEntry(value: unknown): value is CoverageHistoryEntry {
  return isRecord(value) && typeof value.date === 'string' && typeof value.commit === 'string'
    && ['screens', 'endpoints', 'scenarios', 'ui', 'api'].every((key) => isNumberOrNull(value[key]))
    && isNumberOrAbsent(value.scenariosCovered) && isNumberOrAbsent(value.scenariosOwed) && isNumberOrAbsent(value.tests);
}

function lines(file: string): string[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter((line) => line.trim() !== '');
}

export function readJsonLines<T>(file: string, isEntry: (value: unknown) => value is T): { entries: T[]; skipped: number } {
  const entries: T[] = [];
  let skipped = 0;
  for (const line of lines(file)) {
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      skipped += 1;
      continue;
    }
    if (isEntry(value)) entries.push(value);
    else skipped += 1;
  }
  return { entries, skipped };
}

export function pruneJsonLines(file: string, keep: number = HISTORY_LIMIT): void {
  const kept = lines(file).slice(-keep);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, kept.length === 0 ? '' : `${kept.join('\n')}\n`);
}

/** The time a line's `date` names, or null when the line has none it can read. */
function lineTime(line: string): number | null {
  try {
    const value: unknown = JSON.parse(line);
    if (!isRecord(value) || typeof value.date !== 'string') return null;
    const time = Date.parse(value.date);
    return Number.isNaN(time) ? null : time;
  } catch {
    return null;
  }
}

/**
 * Appends `entry` and drops lines dated more than `days` before it. A line with no date it can
 * read is kept, so readJsonLines still reports it as skipped instead of it vanishing.
 */
export function appendJsonLineWithinDays<T extends { date: string }>(file: string, entry: T, days: number): void {
  const oldest = Date.parse(entry.date) - days * 24 * 60 * 60 * 1000;
  const kept = [...lines(file), JSON.stringify(entry)].filter((line) => {
    const time = lineTime(line);
    return time === null || time >= oldest;
  });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${kept.join('\n')}\n`);
}

export function appendJsonLine(file: string, entry: unknown, keep: number = HISTORY_LIMIT): void {
  const kept = [...lines(file), JSON.stringify(entry)].slice(-keep);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${kept.join('\n')}\n`);
}
