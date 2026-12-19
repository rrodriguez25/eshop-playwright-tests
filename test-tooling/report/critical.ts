/**
 * How a run's critical flows did: the tests tagged `@critical` (conventions §9), counted as merge
 * readiness counts them. It only reports; what blocks is decided in `verdict.ts`, as for any test.
 */
import type { TestRecord } from './types';
import { isFailure, isPass, isPresentKnownBug } from './verdict';

export const CRITICAL_TAG = '@critical';

export interface CriticalSummary {
  /** Tests tagged @critical that ran: skipped ones are left out. */
  total: number;
  /** Passed, on a retry included, and not excused by a known bug. */
  passed: number;
  /** Titles of the ones that failed. */
  failed: string[];
  /** Ones a present known bug excused, with the bug's id. */
  knownBugs: { title: string; bug: string }[];
}

/** Null when the run has no critical test, so a scoped run that skipped them shows no line. */
export function summarizeCritical(tests: readonly TestRecord[]): CriticalSummary | null {
  const critical = tests.filter((t) => t.tags.includes(CRITICAL_TAG) && t.outcome !== 'skipped');
  if (critical.length === 0) return null;
  return {
    total: critical.length,
    passed: critical.filter(isPass).length,
    failed: critical.filter(isFailure).map((t) => t.title),
    knownBugs: critical.filter(isPresentKnownBug).map((t) => ({ title: t.title, bug: t.knownBug?.bugId ?? '' })),
  };
}
