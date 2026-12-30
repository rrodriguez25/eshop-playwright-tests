/**
 * How a run's critical flows did. The flows are the catalog rows marked `critical`
 * (docs/scenario-catalog.md); a flow's tests are the `@critical` tests that claim its row, counted
 * as merge readiness counts them. It only reports: what blocks is decided in `verdict.ts`, as for
 * any test. Rules: docs/reporting.md.
 */
import { CRITICAL_TAG, type CriticalFlow } from '../scenarios/critical';
import type { TestRecord } from './types';
import { isFailure, isPass, isPresentKnownBug } from './verdict';

export { CRITICAL_TAG };

/** A critical flow, and whether a `@critical` test in the suite claims it (from the specs, not the run). */
export interface CriticalFlowInput extends CriticalFlow {
  tested: boolean;
}

/**
 * - `passing`: every test of the flow that ran passed (a retry pass included).
 * - `failing`: one failed.
 * - `known-bug`: none failed, and a present known bug excused one.
 * - `not-run`: the suite has a test for it, but none ran (a scoped run, or skipped).
 * - `not-tested`: no `@critical` test claims the row.
 */
export type FlowStatus = 'passing' | 'failing' | 'known-bug' | 'not-run' | 'not-tested';

export interface FlowTest {
  title: string;
  result: 'passed' | 'failed' | 'known-bug';
  /** The present known bug's id, for `known-bug`. */
  bug?: string;
}

export interface FlowResult extends CriticalFlow {
  status: FlowStatus;
  /** The flow's tests that ran. */
  tests: FlowTest[];
}

export interface CriticalSummary {
  /** Every critical flow, in catalog order. */
  flows: FlowResult[];
  /** Flows whose status is `passing`. */
  passing: number;
}

function testResult(test: TestRecord): FlowTest {
  if (isFailure(test)) return { title: test.title, result: 'failed' };
  if (isPresentKnownBug(test)) return { title: test.title, result: 'known-bug', bug: test.knownBug?.bugId ?? '' };
  return { title: test.title, result: 'passed' };
}

function flowStatus(flow: CriticalFlowInput, ran: readonly TestRecord[]): FlowStatus {
  if (ran.length === 0) return flow.tested ? 'not-run' : 'not-tested';
  if (ran.some(isFailure)) return 'failing';
  if (ran.some(isPresentKnownBug)) return 'known-bug';
  return ran.every(isPass) ? 'passing' : 'failing';
}

/**
 * Null when no `@critical` test ran, so a scoped run that ran none shows no card and a full run
 * always does.
 */
export function summarizeCritical(tests: readonly TestRecord[], flows: readonly CriticalFlowInput[]): CriticalSummary | null {
  const critical = tests.filter((t) => t.tags.includes(CRITICAL_TAG) && t.outcome !== 'skipped');
  if (critical.length === 0) return null;
  const results = flows.map((flow): FlowResult => {
    const ran = critical.filter((t) => t.claims.includes(flow.id));
    return { id: flow.id, module: flow.module, name: flow.name, behaviour: flow.behaviour, risk: flow.risk, status: flowStatus(flow, ran), tests: ran.map(testResult) };
  });
  return { flows: results, passing: results.filter((flow) => flow.status === 'passing').length };
}

/**
 * A name for a flow measured before critical rows had a `criticalName` (an old coverage.json): its first test's title, without the describe path before
 * `›` and the feature before ` - ` ("Ordering - A customer buys two products" → "A customer buys
 * two products"). With no test, its behaviour, which the page cuts to one line.
 */
export function flowName(testTitles: readonly string[], behaviour: string): string {
  const title = testTitles[0];
  if (title === undefined) return behaviour;
  const last = title.split(' › ').pop() ?? title;
  const dash = last.indexOf(' - ');
  return dash === -1 ? last : last.slice(dash + ' - '.length);
}
