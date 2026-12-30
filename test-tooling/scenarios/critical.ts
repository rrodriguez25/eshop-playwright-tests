/**
 * Critical flows: the catalog rows that carry `critical`, the business risk if the behaviour broke.
 * They are the list of critical flows; the `@critical` tag on a test's describe is how runs select
 * them. `check:scenarios` keeps the two in step. Rules: docs/scenario-catalog.md.
 */
import type { CatalogFile, Problem } from '../types';

export const CRITICAL_TAG = '@critical';

/** A critical flow: its row, the module whose catalog has it, its short name and the business risk. */
export interface CriticalFlow {
  id: string;
  module: string;
  name: string;
  behaviour: string;
  risk: string;
}

/** What the check needs of a test: where it is, its describe tags and the rows it claims. */
export interface TaggedClaim {
  file: string;
  line: number;
  title: string;
  tags: string[];
  claimedIds: string[];
}

/** The active rows marked critical, in catalog order. */
export function criticalFlows(catalogs: readonly CatalogFile[]): CriticalFlow[] {
  return catalogs.flatMap((catalog) => catalog.scenarios
    .filter((row) => row.status === 'active' && row.critical !== undefined)
    .map((row) => ({ id: row.id, module: catalog.module, name: row.criticalName ?? row.id, behaviour: row.behaviour, risk: row.critical ?? '' })));
}

/**
 * - A retired row isn't a critical flow any more: its `critical` goes.
 * - A critical row has a `criticalName`, the name the report pages show, and only a critical row has one.
 * - Every critical row is claimed by at least one `@critical` test, so a flow can't go untested.
 * - Every `@critical` test claims at least one critical row, so every test run as critical is on the list.
 */
export function criticalProblems(catalogs: readonly CatalogFile[], tests: readonly TaggedClaim[]): Problem[] {
  const problems: Problem[] = [];
  for (const catalog of catalogs) {
    for (const row of catalog.scenarios) {
      if (row.status === 'retired' && row.critical !== undefined) {
        problems.push({ level: 'error', where: `${catalog.module}.scenarios.json ${row.id}`, message: 'is retired but marked critical; remove its critical' });
      }
      if (row.critical !== undefined && row.criticalName === undefined) {
        problems.push({ level: 'error', where: `${catalog.module}.scenarios.json ${row.id}`, message: 'is marked critical but has no criticalName; give it the short name the report pages show' });
      }
      if (row.critical === undefined && row.criticalName !== undefined) {
        problems.push({ level: 'error', where: `${catalog.module}.scenarios.json ${row.id}`, message: "has a criticalName but isn't marked critical; remove it, or add its critical" });
      }
    }
  }
  const flows = criticalFlows(catalogs);
  const flowIds = new Set(flows.map((flow) => flow.id));
  const criticalTests = tests.filter((test) => test.tags.includes(CRITICAL_TAG));
  for (const flow of flows) {
    if (!criticalTests.some((test) => test.claimedIds.includes(flow.id))) {
      problems.push({
        level: 'error',
        where: `${flow.module}.scenarios.json ${flow.id}`,
        message: `is a critical flow but no ${CRITICAL_TAG} test claims it; claim it from a test whose describe is tagged ${CRITICAL_TAG}`,
      });
    }
  }
  for (const test of criticalTests) {
    if (!test.claimedIds.some((id) => flowIds.has(id))) {
      problems.push({
        level: 'error',
        where: `${test.file}:${test.line}`,
        message: `is tagged ${CRITICAL_TAG} but claims no critical row; mark the row it proves critical (its business risk), or drop the tag`,
      });
    }
  }
  return problems;
}
