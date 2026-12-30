/**
 * Scenario-catalog coverage per module and in total: breadth (screens and endpoints a covered row
 * names, at least once) and depth (scenario obligations covered, the model `pnpm scenarios:report`
 * uses, so the site and the command line agree). Coverage is static: a row is covered when a test
 * claims it, whether or not that test passed. Rules: docs/reporting.md.
 */
import type { CheckResult } from '../scenarios/check';
import { buildModuleReport } from '../scenarios/report';
import { criticalFlows } from '../scenarios/critical';
import type { ObligationState } from '../scenarios/obligations';
import type { ScenarioRow } from '../types';

export interface Ratio {
  covered: number;
  total: number;
}

export type CoverageStatus = 'high' | 'moderate' | 'low' | 'none';

export interface ItemCoverage {
  id: string;
  covered: boolean;
  /** Covered rows that name the item. */
  rows: string[];
  /** Tests claiming those rows, as `<file>:<line> <title>`. */
  tests: string[];
}

export interface CoverageFigures {
  screens: Ratio;
  endpoints: Ratio;
  /** UI and API obligations together: the status follows this. */
  scenarios: Ratio;
  ui: Ratio;
  api: Ratio;
  /** Active rows with a covered obligation. */
  rows: Ratio;
  status: CoverageStatus;
}

export interface ModuleCoverage extends CoverageFigures {
  id: string;
  name: string;
  screenItems: ItemCoverage[];
  endpointItems: ItemCoverage[];
}

/**
 * A critical flow (a row marked critical) and its coverage, as `scenarios:report` counts a row:
 * `covered` when a test that runs and isn't a known bug claims it, `blocked` when its only tests are
 * known bugs, `missing` when no test that runs claims it.
 */
export interface CriticalFlowCoverage {
  id: string;
  module: string;
  /** Its short name; absent in reports measured before critical rows were named. */
  name?: string;
  behaviour: string;
  risk: string;
  state: ObligationState;
  /** The tests claiming it, as `<file>:<line> <title>`. */
  tests: string[];
}

export interface CoverageReport {
  measuredAt: string;
  commit: string;
  totals: CoverageFigures;
  modules: ModuleCoverage[];
  /** Absent in reports measured before critical flows were marked on their rows. */
  critical?: CriticalFlowCoverage[];
}

const HIGH = 0.8;
const MODERATE = 0.5;

export function percent(ratio: Ratio): number | null {
  return ratio.total === 0 ? null : ratio.covered / ratio.total;
}

export function coverageStatus(scenarios: Ratio): CoverageStatus {
  const value = percent(scenarios);
  if (value === null) return 'none';
  if (value >= HIGH) return 'high';
  return value >= MODERATE ? 'moderate' : 'low';
}

const ratioOf = (items: { covered: boolean }[]): Ratio => ({ covered: items.filter((i) => i.covered).length, total: items.length });
const sum = (ratios: Ratio[]): Ratio => ratios.reduce((a, b) => ({ covered: a.covered + b.covered, total: a.total + b.total }), { covered: 0, total: 0 });

export function computeCoverage(result: CheckResult, measuredAt: string, commit: string): CoverageReport {
  const activeRows: ScenarioRow[] = result.catalogs.flatMap((c) => c.scenarios.filter((r) => r.status === 'active'));
  const coveredIds = new Set(result.obligations.filter((o) => o.state === 'covered').map((o) => o.rowId));
  const coveredRows = activeRows.filter((r) => coveredIds.has(r.id));
  const testsOf = (rowIds: string[]) => [...new Set(result.claims
    .filter((c) => !c.skipped && !c.knownBug && c.ids.some((id) => rowIds.includes(id)))
    .map((c) => `${c.file}:${c.line} ${c.title}`))];
  const itemCoverage = (id: string, named: (row: ScenarioRow) => string[]): ItemCoverage => {
    const rows = coveredRows.filter((r) => named(r).includes(id)).map((r) => r.id);
    return { id, covered: rows.length > 0, rows, tests: testsOf(rows) };
  };

  const modules: ModuleCoverage[] = result.modules.map((module) => {
    const screenItems = result.inventory.screens
      .filter((s) => s.module === module.id && s.unreachable === undefined)
      .map((s) => itemCoverage(s.id, (r) => r.screens));
    const endpointItems = result.inventory.endpoints
      .filter((e) => e.module === module.id && e.unreachable === undefined)
      .map((e) => itemCoverage(e.id, (r) => r.endpoints));
    const { summary } = buildModuleReport(module.id, result);
    const ui = { covered: summary.ui.covered, total: summary.ui.owed };
    const api = { covered: summary.api.covered, total: summary.api.owed };
    const scenarios = sum([ui, api]);
    const own = result.catalogs.filter((c) => c.module === module.id).flatMap((c) => c.scenarios.filter((r) => r.status === 'active'));
    return {
      id: module.id, name: module.name,
      screens: ratioOf(screenItems), endpoints: ratioOf(endpointItems), scenarios, ui, api,
      rows: { covered: own.filter((r) => coveredIds.has(r.id)).length, total: own.length },
      status: coverageStatus(scenarios), screenItems, endpointItems,
    };
  });

  const totalOf = (pick: (m: ModuleCoverage) => Ratio) => sum(modules.map(pick));
  const scenarios = totalOf((m) => m.scenarios);
  return {
    measuredAt,
    commit,
    totals: {
      screens: totalOf((m) => m.screens), endpoints: totalOf((m) => m.endpoints), scenarios,
      ui: totalOf((m) => m.ui), api: totalOf((m) => m.api), rows: totalOf((m) => m.rows), status: coverageStatus(scenarios),
    },
    modules,
    critical: criticalFlows(result.catalogs).map((flow) => {
      // Its best state on any layer: one covered layer makes the flow covered.
      const states = result.obligations.filter((o) => o.rowId === flow.id).map((o) => o.state);
      const state = states.includes('covered') ? 'covered' : states.includes('blocked') ? 'blocked' : 'missing';
      // Its tests, known bugs included, so a blocked flow still names the test that shows the bug.
      const tests = [...new Set(result.claims.filter((c) => !c.skipped && c.ids.includes(flow.id)).map((c) => `${c.file}:${c.line} ${c.title}`))];
      return { ...flow, state, tests };
    }),
  };
}
