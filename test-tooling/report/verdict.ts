/**
 * The run's go/no-go verdict, the failure categories, and what a run may change on the report
 * site. Rules (decided with the user): docs/reporting.md.
 */
import type { TestRecord } from './types';

export type Category = 'known-bug' | 'flaky' | 'not-triaged';

export const CATEGORY_LABELS: Record<Category, string> = {
  'known-bug': 'Known bug',
  flaky: 'Flaky',
  'not-triaged': 'Not yet triaged',
};

/** GO at or above this pass rate, inclusive. */
export const GATE_THRESHOLD = 0.9;

export interface RunCounts {
  total: number;
  passed: number;
  failed: number;
  knownBugs: number;
  /** Failures in the Flaky category; they are counted in `failed` too. */
  flaky: number;
  skipped: number;
}

export type Verdict =
  | { kind: 'GO' | 'NO-GO'; passRate: number }
  | { kind: 'INCOMPLETE'; passRate: number | null; reasons: string[] };

export interface VerdictInput {
  tests: TestRecord[];
  /** Tests the suite holds (`playwright test --list`). */
  expectedTests: number;
  shards: number;
  /** Shards that produced a blob report. */
  shardsReported: number;
}

const isPresentKnownBug = (test: TestRecord) => test.knownBug?.outcome === 'present';
/** A pass, including one on retry, that isn't an excused known bug. */
const isPass = (test: TestRecord) => (test.outcome === 'expected' || test.outcome === 'flaky') && !isPresentKnownBug(test);
const isFailure = (test: TestRecord) => test.outcome === 'unexpected';

/**
 * The failure category, first match wins; null for anything that isn't a failure or a present
 * known bug. A retry that passed is a regular pass, whatever Allure's history says.
 */
export function categorize(test: TestRecord, allureFlaky: boolean): Category | null {
  if (isPresentKnownBug(test)) return 'known-bug';
  if (!isFailure(test)) return null;
  return allureFlaky ? 'flaky' : 'not-triaged';
}

export function countRun(tests: TestRecord[], flakyTitles: ReadonlySet<string>): RunCounts {
  return {
    total: tests.length,
    passed: tests.filter(isPass).length,
    failed: tests.filter(isFailure).length,
    knownBugs: tests.filter(isPresentKnownBug).length,
    flaky: tests.filter((t) => categorize(t, flakyTitles.has(t.title)) === 'flaky').length,
    skipped: tests.filter((t) => t.outcome === 'skipped').length,
  };
}

/** passed / (passed + failed), skipped tests and present known bugs left out of both; null with neither. */
export function passRate(tests: TestRecord[]): number | null {
  const passed = tests.filter(isPass).length;
  const failed = tests.filter(isFailure).length;
  return passed + failed === 0 ? null : passed / (passed + failed);
}

export function decideVerdict(input: VerdictInput): Verdict {
  const { tests } = input;
  const rate = passRate(tests);
  const reasons: string[] = [];
  const preflight = tests.filter((t) => t.project === 'preflight');
  const preflightFailed = preflight.filter(isFailure).length;
  if (!preflight.some((t) => t.outcome !== 'skipped')) reasons.push('Preflight did not run');
  else if (preflightFailed > 0) reasons.push(`Preflight failed: ${preflightFailed} check(s) failed`);
  if (input.shardsReported < input.shards) {
    reasons.push(`${input.shards - input.shardsReported} of ${input.shards} shard(s) produced no results`);
  }
  if (tests.length < input.expectedTests) reasons.push(`${tests.length} of ${input.expectedTests} tests reported`);
  if (rate === null) reasons.push('No results count toward the gate');
  if (reasons.length > 0 || rate === null) return { kind: 'INCOMPLETE', passRate: rate, reasons };
  return { kind: rate >= GATE_THRESHOLD ? 'GO' : 'NO-GO', passRate: rate };
}

/**
 * The rate as a percentage floored to one decimal, so a rate under the threshold never shows as
 * the threshold: 0.8996 → '89.9%'. The epsilon keeps floating-point error (0.57 * 1000 =
 * 569.999…) from flooring a whole number down.
 */
export function formatRate(rate: number): string {
  const tenths = Math.floor(rate * 1000 + 1e-9);
  const whole = tenths % 10 === 0;
  return `${whole ? tenths / 10 : (tenths / 10).toFixed(1)}%`;
}

export interface PublishPlan {
  appendHistory: boolean;
  updateLatest: boolean;
  updateBadge: boolean;
  measureCoverage: boolean;
}

/**
 * Only complete runs on main (scheduled or by hand) feed history, latest and the badge; only the
 * scheduled run on main measures coverage, even when INCOMPLETE.
 */
/** coverageRequested: a Regression started by hand on main with "measure coverage" ticked. */
export function publishPlan(input: { isMain: boolean; isScheduled: boolean; isScoped?: boolean; coverageRequested?: boolean; verdict: Verdict }): PublishPlan {
  // A scoped run tests a selection, so it says nothing about the whole suite: it changes nothing shared.
  const main = input.isMain && !input.isScoped;
  const counts = main && input.verdict.kind !== 'INCOMPLETE';
  return { appendHistory: counts, updateLatest: counts, updateBadge: counts, measureCoverage: main && (input.isScheduled || input.coverageRequested === true) };
}
