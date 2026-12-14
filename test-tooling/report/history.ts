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
  verdict: 'GO' | 'NO-GO';
  passRate: number;
  counts: RunCounts;
  durationMs: number;
  /** Titles Allure marked flaky in this run, whatever their status. */
  flakyTests: string[];
  /** Per area (module id or `suite`): tests passed and failed. */
  areas: Record<string, { passed: number; failed: number }>;
}

export interface CoverageHistoryEntry {
  date: string;
  commit: string;
  screens: number | null;
  endpoints: number | null;
  scenarios: number | null;
  ui: number | null;
  api: number | null;
}

const isNumberOrNull = (value: unknown) => value === null || typeof value === 'number';

export function isSummaryHistoryEntry(value: unknown): value is SummaryHistoryEntry {
  return isRecord(value)
    && typeof value.runId === 'string' && typeof value.date === 'string' && typeof value.commit === 'string'
    && (value.verdict === 'GO' || value.verdict === 'NO-GO') && typeof value.passRate === 'number'
    && isRecord(value.counts) && typeof value.durationMs === 'number'
    && Array.isArray(value.flakyTests) && isRecord(value.areas);
}

export function isCoverageHistoryEntry(value: unknown): value is CoverageHistoryEntry {
  return isRecord(value) && typeof value.date === 'string' && typeof value.commit === 'string'
    && ['screens', 'endpoints', 'scenarios', 'ui', 'api'].every((key) => isNumberOrNull(value[key]));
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

export function appendJsonLine(file: string, entry: unknown, keep: number = HISTORY_LIMIT): void {
  const kept = [...lines(file), JSON.stringify(entry)].slice(-keep);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${kept.join('\n')}\n`);
}
