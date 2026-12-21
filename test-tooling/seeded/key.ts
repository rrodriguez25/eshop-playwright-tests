/**
 * The answer key for seeded faults, `data/seeded-faults.json`: each fault planted in the fork's
 * `seeded-faults` branch or made by the Regression workflow, its true kind, and the tests it fails.
 * Used by `pnpm check:seeded` and, later, to score Loop B's triage. Rules: docs/seeded-faults.md.
 */
import { isRecord } from '../json';
import type { Problem } from '../types';

export type SeededFaultKind = 'eshop-bug' | 'test-issue' | 'environment';

export interface SeededFault {
  id: string;
  kind: SeededFaultKind;
  description: string;
  /**
   * What makes the fault, written to survive a rebase of the seeded branch: for a fault made in
   * eShop, the seeded commit's subject and the file it changes; for the environment, the workflow step.
   */
  cause: { commit?: string; file?: string; step?: string };
  /** The titles of the tests it fails, as written in `test(...)`, without their describe. */
  tests: string[];
}

const KINDS: readonly SeededFaultKind[] = ['eshop-bug', 'test-issue', 'environment'];

/** Validates the key. Throws on the first invalid field, naming the fault and the field. */
export function parseSeededFaults(raw: unknown): SeededFault[] {
  if (!Array.isArray(raw)) throw new Error('seeded-faults.json: must be a list of faults');
  const seen = new Set<string>();
  return raw.map((value, index) => {
    if (!isRecord(value)) throw new Error(`seeded-faults.json: fault ${index + 1} must be an object`);
    const id = text(value.id, `fault ${index + 1}`, 'id');
    if (seen.has(id)) throw new Error(`seeded-faults.json: "${id}" is listed twice`);
    seen.add(id);
    const kind = KINDS.find((k) => k === value.kind);
    if (kind === undefined) {
      throw new Error(`seeded-faults.json: "${id}".kind must be "eshop-bug", "test-issue" or "environment"`);
    }
    const description = text(value.description, `"${id}"`, 'description');
    const cause = isRecord(value.cause) ? value.cause : {};
    const commit = optionalText(cause.commit);
    const file = optionalText(cause.file);
    const step = optionalText(cause.step);
    if (kind === 'environment' ? step === undefined : commit === undefined || file === undefined) {
      throw new Error(kind === 'environment'
        ? `seeded-faults.json: "${id}".cause needs the workflow step that makes it`
        : `seeded-faults.json: "${id}".cause needs commit and file for a fault made in eShop`);
    }
    const tests = Array.isArray(value.tests) ? value.tests.filter((t): t is string => typeof t === 'string' && t.length > 0) : [];
    if (tests.length === 0 || !Array.isArray(value.tests) || tests.length !== value.tests.length) {
      throw new Error(`seeded-faults.json: "${id}".tests must list at least one test title`);
    }
    const fault: SeededFault = { id, kind, description, cause: kind === 'environment' ? { step } : { commit, file }, tests };
    return fault;
  });
}

/**
 * Each listed title must name exactly one test. `testTitles` are full titles (describes and the
 * test joined with ` › `); a key title matches their last part.
 */
export function checkSeededFaults(faults: SeededFault[], testTitles: string[]): Problem[] {
  const ownTitles = testTitles.map((full) => full.split(' › ').at(-1) ?? full);
  const problems: Problem[] = [];
  for (const fault of faults) {
    for (const title of fault.tests) {
      const matches = ownTitles.filter((own) => own === title).length;
      if (matches === 0) problems.push({ level: 'error', where: fault.id, message: `"${title}" is not a test in the suite` });
      if (matches > 1) problems.push({ level: 'error', where: fault.id, message: `"${title}" names ${matches} tests` });
    }
  }
  return problems;
}

function text(value: unknown, owner: string, field: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`seeded-faults.json: ${owner}.${field} must be a non-empty string`);
  return value;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
