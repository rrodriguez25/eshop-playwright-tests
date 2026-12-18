/** Turns Playwright's test and result objects into the records the run report is built from. */
import path from 'node:path';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { KNOWN_BUG_OUTCOMES, type KnownBugOutcome } from '../bugs/bug-list';
import { KNOWN_BUG_ANNOTATION } from '../bugs/known-bug';
import { SCENARIO_ANNOTATION } from '../scenarios/claims';
import type { Evidence, KnownBugMark, Outcome, TestRecord } from './types';

const MAX_ERROR_LENGTH = 4000;
const ANSI = /\u001b\[[0-9;]*m/g;
const OUTCOMES: readonly Outcome[] = ['expected', 'unexpected', 'flaky', 'skipped'];

const isOutcome = (value: string): value is Outcome => OUTCOMES.some((outcome) => outcome === value);
const isKnownBugOutcome = (value: string): value is KnownBugOutcome =>
  KNOWN_BUG_OUTCOMES.some((outcome) => outcome === value);

/** `<id>: <outcome>` as `knownBug()` writes it, or null. */
function knownBugMark(result: TestResult): KnownBugMark | null {
  const annotation = result.annotations.filter((a) => a.type === KNOWN_BUG_ANNOTATION).at(-1);
  const match = /^(\S+): (\S+)$/.exec(annotation?.description ?? '');
  const [, bugId, outcome] = match ?? [];
  if (bugId === undefined || outcome === undefined || !isKnownBugOutcome(outcome)) return null;
  return { bugId, outcome };
}

/** Row ids from the `scenario` annotations `claims()` adds (`<ID> <layer>`), once each. */
function claimedRows(test: TestCase): string[] {
  const ids = test.annotations
    .filter((a) => a.type === SCENARIO_ANNOTATION)
    .map((a) => (a.description ?? '').split(' ')[0] ?? '')
    .filter((id) => id !== '');
  return [...new Set(ids)];
}

function errorText(result: TestResult): string | null {
  const message = result.errors[0]?.message;
  if (message === undefined) return null;
  return message.replace(ANSI, '').slice(0, MAX_ERROR_LENGTH);
}

export function toTestRecord(test: TestCase, results: TestResult[], evidence: Evidence, repoRoot: string): TestRecord {
  const last = results.at(-1);
  const titlePath = test.titlePath();
  const outcome = test.outcome();
  return {
    title: titlePath.slice(3).join(' › '),
    file: path.relative(repoRoot, test.location.file).split(path.sep).join('/'),
    line: test.location.line,
    project: titlePath[1] ?? '',
    tags: [...test.tags],
    claims: claimedRows(test),
    outcome: isOutcome(outcome) ? outcome : 'unexpected',
    status: last?.status ?? 'skipped',
    retries: Math.max(results.length - 1, 0),
    durationMs: last?.duration ?? 0,
    knownBug: last ? knownBugMark(last) : null,
    error: last ? errorText(last) : null,
    steps: last ? last.steps.filter((s) => s.category === 'test.step').map((s) => s.title) : [],
    evidence,
  };
}

export interface EvidenceFile {
  from: string;
  name: string;
  kind: keyof Evidence;
}

/** The screenshot and trace of a result that has them on disk, named by the test's index. */
/**
 * Workers per shard, from the slots tests ran in: Playwright numbers a shard's parallel slots from
 * 0, so the highest index plus one is how many ran at once. Null when no test ran.
 */
export function workerCount(results: Pick<TestResult, 'parallelIndex'>[]): number | null {
  if (results.length === 0) return null;
  return Math.max(...results.map((result) => result.parallelIndex)) + 1;
}

export function evidenceFiles(index: number, result: TestResult): EvidenceFile[] {
  const files: EvidenceFile[] = [];
  for (const attachment of result.attachments) {
    if (!attachment.path) continue;
    if (attachment.name === 'screenshot' && attachment.contentType === 'image/png') {
      files.push({ from: attachment.path, name: `${index}-screenshot.png`, kind: 'screenshot' });
    } else if (attachment.name === 'trace' && attachment.contentType === 'application/zip') {
      files.push({ from: attachment.path, name: `${index}-trace.zip`, kind: 'trace' });
    }
  }
  return files;
}

/** Worst first: a test that failed in any shard failed. */
const OUTCOME_RANK: Record<Outcome, number> = { unexpected: 0, flaky: 1, expected: 2, skipped: 3 };

/**
 * One record per test. Every shard runs the projects the sharded ones depend on (preflight), so
 * merge-reports holds those tests once per shard; counted twice they'd inflate the totals and hide
 * tests a run lost. The worst outcome is kept, in first-seen order.
 */
export function mergeDuplicateRecords(records: TestRecord[]): TestRecord[] {
  const byKey = new Map<string, TestRecord>();
  for (const record of records) {
    const key = `${record.project}|${record.file}|${record.line}|${record.title}`;
    const seen = byKey.get(key);
    if (seen === undefined || OUTCOME_RANK[record.outcome] < OUTCOME_RANK[seen.outcome]) byKey.set(key, record);
  }
  return [...byKey.values()];
}
