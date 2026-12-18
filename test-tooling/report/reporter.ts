import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { REPO_ROOT } from '../../config/paths';
import { EVIDENCE_DIR, RUN_RESULTS_FILE } from '../paths';
import { evidenceFiles, mergeDuplicateRecords, toTestRecord, workerCount } from './run-results';
import type { Evidence, RunResults, TestRecord } from './types';

/**
 * Writes every test's final result to `test-results/run-results.json`, and copies the screenshot
 * and trace of each failure and present known bug to `test-results/evidence/`. Run in the report
 * job's merge-reports, where the run spans every shard; the report site is built from its output
 * (`pnpm report:site`). Default export: Playwright loads reporters that way.
 */
export default class RunResultsReporter implements Reporter {
  private readonly results = new Map<TestCase, TestResult[]>();
  private readonly evidence = new Map<TestCase, Evidence>();

  onBegin(): void {
    rmSync(EVIDENCE_DIR, { recursive: true, force: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const attempts = this.results.get(test) ?? [];
    attempts.push(result);
    this.results.set(test, attempts);
    // Attachments are copied now, while their files are sure to exist; onEnd decides what is kept.
    const index = [...this.results.keys()].indexOf(test);
    const evidence: Evidence = {};
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    for (const file of evidenceFiles(index, result)) {
      if (!existsSync(file.from)) continue;
      copyFileSync(file.from, path.join(EVIDENCE_DIR, file.name));
      evidence[file.kind] = file.name;
    }
    if (evidence.screenshot !== undefined || evidence.trace !== undefined) {
      this.evidence.set(test, { ...this.evidence.get(test), ...evidence });
    }
  }

  onEnd(result: FullResult): void {
    const tests: TestRecord[] = [];
    for (const [test, attempts] of this.results) {
      const keep = test.outcome() !== 'expected' || attempts.at(-1)?.annotations.some(isPresentKnownBug);
      const evidence = this.evidence.get(test) ?? {};
      if (!keep) removeEvidence(evidence);
      tests.push(toTestRecord(test, attempts, keep ? evidence : {}, REPO_ROOT));
    }
    const report: RunResults = {
      status: result.status,
      startTime: result.startTime.toISOString(),
      durationMs: result.duration,
      workers: workerCount([...this.results.values()].flat()),
      tests: mergeDuplicateRecords(tests),
    };
    mkdirSync(path.dirname(RUN_RESULTS_FILE), { recursive: true });
    writeFileSync(RUN_RESULTS_FILE, `${JSON.stringify(report, null, 2)}\n`);
  }

  printsToStdio(): boolean {
    return false;
  }
}

function isPresentKnownBug(annotation: { type: string; description?: string }): boolean {
  return annotation.type === 'known-bug' && (annotation.description ?? '').endsWith(': present');
}

function removeEvidence(evidence: Evidence): void {
  for (const name of [evidence.screenshot, evidence.trace]) {
    if (name !== undefined) rmSync(path.join(EVIDENCE_DIR, name), { force: true });
  }
}
