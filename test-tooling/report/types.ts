/**
 * The data the run report is built from: one record per test, written by the run-results
 * reporter in the report job's merge-reports (test-tooling/report/reporter.ts). Rules:
 * docs/reporting.md.
 */
import type { FullResult, TestResult } from '@playwright/test/reporter';
import type { KnownBugOutcome } from '../bugs/bug-list';

/** Playwright's `test.outcome()`: `flaky` is a test that failed and then passed on retry. */
export type Outcome = 'expected' | 'unexpected' | 'flaky' | 'skipped';

export interface KnownBugMark {
  bugId: string;
  outcome: KnownBugOutcome;
}

/** File names inside the evidence folder. */
export interface Evidence {
  screenshot?: string;
  trace?: string;
}

export interface TestRecord {
  /** The describes and the test's title joined with ` › `, without project and file. */
  title: string;
  /** Repo-relative, forward slashes. */
  file: string;
  line: number;
  project: string;
  /** The test's tags, with `@`. */
  tags: string[];
  /** Row ids the test claims with `claims()`. */
  claims: string[];
  outcome: Outcome;
  /** Status of the last attempt. */
  status: TestResult['status'];
  /** Attempts after the first. */
  retries: number;
  /** Duration of the last attempt. */
  durationMs: number;
  /** The last attempt's `knownBug()` outcome, null without one. */
  knownBug: KnownBugMark | null;
  /** The last attempt's first error, without ANSI colours, at most 4000 characters. */
  error: string | null;
  /** Titles of the last attempt's top-level `test.step`s. */
  steps: string[];
  evidence: Evidence;
}

export interface RunResults {
  status: FullResult['status'];
  /** When the run started; in merge-reports, the earliest shard's start. */
  startTime: string;
  /** Wall-clock of the run; in merge-reports, from the first shard's start to the last one's end. */
  durationMs: number;
  /**
   * Workers per shard: the most worker slots any shard ran at once. Absent in files written before
   * it was recorded; null when no test ran.
   */
  workers?: number | null;
  tests: TestRecord[];
}
