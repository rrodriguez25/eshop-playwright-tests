/**
 * Builds one run's part of the report site, and on main the shared parts (history, latest, badge,
 * coverage), from the run's results. What a run may change is `publishPlan`'s call; this file only
 * carries it out. Layout and rules: docs/reporting.md.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BugEntry } from '../bugs/bug-list';
import { isRecord } from '../json';
import { EVIDENCE_DIR } from '../paths';
import { labelAllureResults, type LabelContext } from './allure-results';
import { testArea } from './area';
import { summarizeCritical, type CriticalFlowInput } from './critical';
import { renderBadge, renderCriticalBadge } from './badge';
import { parseDrift, renderBugsPage } from './bugs-page';
import { percent, type CoverageReport } from './coverage';
import { renderCoveragePage } from './coverage-page';
import { renderRunsPage } from './runs-page';
import {
  appendJsonLine, appendJsonLineWithinDays, COVERAGE_HISTORY_DAYS, isCoverageHistoryEntry, isIncompleteRunEntry, pruneJsonLines, readJsonLines, readSummaryHistory,
  type CoverageHistoryEntry, type IncompleteRunEntry, type SummaryHistoryEntry,
} from './history';
import { collectMetadata, type RunMetadata } from './metadata';
import { renderSummaryPage, type SummaryTest } from './summary-page';
import type { RunResults, TestRecord } from './types';
import { categorize, countRun, decideVerdict, publishPlan, type PublishPlan, type Verdict } from './verdict';

export interface SiteInput {
  siteDir: string;
  /** Like `runs/2026-12-15-regression-123-1`, relative to siteDir. */
  runFolder: string;
  /** The site's root URL, without a trailing slash. */
  siteUrl: string;
  runResults: RunResults;
  labels: LabelContext;
  /** Every catalog row by id, with what the summary's Tests table filters on. */
  scenarioRows: ReadonlyMap<string, ScenarioFacets>;
  /** The critical flows (rows marked critical), each with whether a @critical test in the specs claims it. */
  criticalFlows: readonly CriticalFlowInput[];
  allureResultDirs: string[];
  expectedTests: number;
  shards: number;
  shardsReported: number;
  isMain: boolean;
  isScheduled: boolean;
  /** A Scoped tests run: it tests a selection, so it changes no shared folder. */
  isScoped?: boolean;
  /** A seeded-faults run (docs/seeded-faults.md): changes no shared folder and reads no Allure history. */
  isSeeded?: boolean;
  /** Measure coverage although not scheduled: a Regression started by hand on main with the box ticked. */
  coverageRequested?: boolean;
  /** `KEEP_DAYS`: how many days the publish keeps run folders (default 14). */
  env: NodeJS.ProcessEnv;
  /** The publish's clock, for the run folders it prunes; tests fix it. */
  now?: Date;
  /** Runs `allure generate`; the history file is the one Allure reads and appends to. */
  generateAllure: (dirs: string[], output: string, historyPath: string, metadata: RunMetadata) => void;
  coverage: () => CoverageReport;
  /** `data/bugs.json` at the tested suite commit, for the Bugs page a Regression on main writes. */
  bugs: Record<string, BugEntry>;
  /** Where the run-results reporter copied screenshots and traces. */
  evidenceDir?: string;
}

/** A catalog row's module, kind and source. */
export interface ScenarioFacets {
  module: string;
  kind: string;
  source: string;
}

export interface SiteOutcome {
  verdict: Verdict;
  plan: PublishPlan;
  /** Paths written, relative to siteDir. */
  written: string[];
}

const TREND_NOTE = "main's trend; this run is not in it";
const SEEDED_TREND_NOTE = 'Seeded faults run: no history, so nothing is marked flaky';
const TESTS_DIR_PREFIX = /^tests\//;

/** How Allure names a test: its file relative to Playwright's testDir, then its title path. */
export function allureFullName(test: TestRecord): string {
  return `${test.file.replace(TESTS_DIR_PREFIX, '')} › ${test.title}`;
}

function allureTestResults(allureDir: string): Record<string, unknown>[] {
  const dir = path.join(allureDir, 'data', 'test-results');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith('.json')).flatMap((name) => {
    try {
      const value: unknown = JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
      return isRecord(value) && value.isRetry !== true && typeof value.fullName === 'string' ? [value] : [];
    } catch {
      return [];
    }
  });
}

/** Allure full name → the fragment that opens its page in the report (`#<id>`). */
export function allureTestLinks(allureDir: string): Map<string, string> {
  const links = new Map<string, string>();
  for (const result of allureTestResults(allureDir)) {
    if (typeof result.fullName === 'string' && typeof result.id === 'string' && !links.has(result.fullName)) {
      links.set(result.fullName, `#${result.id}`);
    }
  }
  return links;
}

/** Allure full names of the tests Allure's history marked flaky in this report. */
export function allureFlakyTitles(allureDir: string): Set<string> {
  return new Set(allureTestResults(allureDir).filter((r) => r.flaky === true).flatMap((r) => (typeof r.fullName === 'string' ? [r.fullName] : [])));
}

function isCoverageReport(value: unknown): value is CoverageReport {
  return isRecord(value) && typeof value.measuredAt === 'string' && typeof value.commit === 'string'
    && isRecord(value.totals) && Array.isArray(value.modules);
}

function readCoverage(file: string): CoverageReport | null {
  if (!existsSync(file)) return null;
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return isCoverageReport(value) ? value : null;
  } catch {
    return null;
  }
}

/** KEEP_DAYS as publish-report.sh reads it: a whole number of days, 14 when unset. */
function keptDays(value: string | undefined): number {
  if (value === undefined || value === '') return 14;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0) throw new Error(`KEEP_DAYS must be a whole number of days, got "${value}"`);
  return days;
}

function areaOf(test: TestRecord, labels: LabelContext): string {
  return testArea(test.tags, test.claims, labels.areas, labels.moduleByPrefix) ?? 'suite';
}

export function buildSite(input: SiteInput): SiteOutcome {
  const { siteDir, runResults, labels } = input;
  const tests = runResults.tests;
  const written: string[] = [];
  const write = (relative: string, content: string) => {
    const file = path.join(siteDir, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    written.push(relative);
  };

  // 1. Verdict and plan.
  const verdict = decideVerdict({ tests, expectedTests: input.expectedTests, shards: input.shards, shardsReported: input.shardsReported });
  const plan = publishPlan({ isMain: input.isMain, isScheduled: input.isScheduled, isScoped: input.isScoped, isSeeded: input.isSeeded, coverageRequested: input.coverageRequested, verdict });
  const metadata = collectMetadata(input.env, runResults.startTime);

  // 2. Label the Allure results.
  labelAllureResults(input.allureResultDirs, labels);

  // 3. Allure's history: main's own file only when this run counts; otherwise a copy, so the report
  //    shows main's trend and main's history is left as it was. A seeded-faults run gets an empty
  //    one: main's history would mark some of its failures Flaky, and they are all to be triaged.
  const mainHistory = path.join(siteDir, 'history', 'history.jsonl');
  let allureHistory = mainHistory;
  if (!plan.appendHistory) {
    allureHistory = path.join(mkdtempSync(path.join(os.tmpdir(), 'allure-history-')), 'history.jsonl');
    if (existsSync(mainHistory) && input.isSeeded !== true) copyFileSync(mainHistory, allureHistory);
  }

  // 4. Generate Allure, then read which tests its history marks flaky.
  const allureDir = path.join(siteDir, input.runFolder, 'allure');
  input.generateAllure(input.allureResultDirs, allureDir, allureHistory, metadata);
  if (plan.appendHistory) pruneJsonLines(mainHistory);
  const flakyNames = allureFlakyTitles(allureDir);
  const testLinks = allureTestLinks(allureDir);
  const flakyTitles = new Set(tests.filter((t) => flakyNames.has(allureFullName(t))).map((t) => t.title));
  const counts = countRun(tests, flakyTitles);

  // 5. Coverage, measured by the scheduled run on main only.
  const coverageFile = path.join(siteDir, 'coverage', 'coverage.json');
  const coverageHistoryFile = path.join(siteDir, 'history', 'coverage-history.jsonl');
  if (plan.measureCoverage) {
    const report = input.coverage();
    write('coverage/coverage.json', `${JSON.stringify(report, null, 2)}\n`);
    const entry: CoverageHistoryEntry = {
      date: report.measuredAt, commit: report.commit,
      screens: percent(report.totals.screens), endpoints: percent(report.totals.endpoints),
      scenarios: percent(report.totals.scenarios), ui: percent(report.totals.ui), api: percent(report.totals.api),
      scenariosCovered: report.totals.scenarios.covered, scenariosOwed: report.totals.scenarios.total,
      // What `playwright test --list` counted for this run: every project, a test generated in a loop
      // once per value. Only a full Regression on main measures coverage, so it's the whole suite.
      tests: input.expectedTests,
    };
    appendJsonLineWithinDays(coverageHistoryFile, entry, COVERAGE_HISTORY_DAYS);
    written.push('history/coverage-history.jsonl');
    const history = readJsonLines(coverageHistoryFile, isCoverageHistoryEntry).entries;
    write('coverage/index.html', renderCoveragePage(report, history, { summary: `${input.siteUrl}/latest/summary/`, regressions: `${input.siteUrl}/regressions/` }));
  }

  // 6. The summary page, with this run in the trend when it counts.
  const areas: SummaryHistoryEntry['areas'] = {};
  for (const test of tests) {
    const area = areaOf(test, labels);
    const tally = areas[area] ?? { passed: 0, failed: 0 };
    if (test.outcome === 'unexpected') tally.failed += 1;
    else if (test.outcome !== 'skipped' && test.knownBug?.outcome !== 'present') tally.passed += 1;
    areas[area] = tally;
  }
  const summaryHistoryFile = path.join(siteDir, 'history', 'summary-history.jsonl');
  const entry: SummaryHistoryEntry | null = verdict.kind === 'INCOMPLETE' ? null : {
    runId: input.env.GITHUB_RUN_ID ?? input.runFolder,
    runUrl: metadata.runUrl,
    date: runResults.startTime,
    commit: input.env.GITHUB_SHA ?? 'local',
    verdict: verdict.kind,
    health: verdict.health,
    counts,
    durationMs: runResults.durationMs,
    flakyTests: [...flakyTitles],
    runFolder: input.runFolder,
    areas,
  };
  const pastTrend = readSummaryHistory(summaryHistoryFile).entries;
  const trend = plan.appendHistory && entry ? [...pastTrend, entry] : pastTrend;
  const summaryTests: SummaryTest[] = tests.map((test) => {
    const area = areaOf(test, labels);
    // A row no catalog has (renamed since the run) adds nothing to the filters.
    const rows = test.claims.flatMap((id) => input.scenarioRows.get(id) ?? []);
    const unique = (values: string[]) => [...new Set(values)];
    return {
      ...test,
      area,
      category: categorize(test, flakyTitles.has(test.title)),
      allureLink: `../allure/${testLinks.get(allureFullName(test)) ?? ''}`,
      modules: unique([area, ...rows.map((row) => row.module)]),
      kinds: unique(rows.map((row) => row.kind)),
      sources: unique(rows.map((row) => row.source)),
      // Registered tags, area and cross alike; the row ids claims() adds as tags are not registered.
      registeredTags: unique(test.tags.filter((tag) => labels.tags.has(tag) || labels.areas.has(tag))),
    };
  });
  const runUrl = `${input.siteUrl}/${input.runFolder}`;
  // Coverage Metrics, Regression runs and Bugs are main's pages: only a Regression on main links them.
  const onMain = input.isMain && input.isScoped !== true && input.isSeeded !== true;
  const critical = summarizeCritical(tests, input.criticalFlows);
  write(`${input.runFolder}/summary/index.html`, renderSummaryPage({
    metadata, verdict, counts, durationMs: runResults.durationMs, workers: runResults.workers ?? null, tests: summaryTests,
    trend, trendNote: input.isSeeded === true ? SEEDED_TREND_NOTE : plan.appendHistory ? null : TREND_NOTE, coverage: readCoverage(coverageFile), critical,
    links: {
      allure: '../allure/', playwright: '../playwright/', coverage: onMain ? `${input.siteUrl}/coverage/` : null, regressions: onMain ? `${input.siteUrl}/regressions/` : null, bugs: onMain ? `${input.siteUrl}/bugs/` : null,
      evidenceBase: 'evidence/', siteUrl: `${runUrl}/summary/`,
    },
  }));
  const evidenceDir = input.evidenceDir ?? EVIDENCE_DIR;
  if (existsSync(evidenceDir)) cpSync(evidenceDir, path.join(siteDir, input.runFolder, 'summary', 'evidence'), { recursive: true });

  // 7. History, and the Regression runs page built from it. A run's summary is linked only while
  //    its folder exists and survives this publish: publish-report.sh deletes folders dated before
  //    KEEP_DAYS ago after this build, by the same rule.
  //    An INCOMPLETE run on main is listed too, from a file of its own that nothing else reads, so
  //    it never reaches the trend, latest or the badge.
  const incompleteRunsFile = path.join(siteDir, 'history', 'incomplete-runs.jsonl');
  const recordIncomplete = onMain && verdict.kind === 'INCOMPLETE';
  if (recordIncomplete) {
    const incompleteEntry: IncompleteRunEntry = {
      runId: input.env.GITHUB_RUN_ID ?? input.runFolder,
      runUrl: metadata.runUrl,
      date: runResults.startTime,
      commit: input.env.GITHUB_SHA ?? 'local',
      reasons: verdict.reasons,
      counts,
      durationMs: runResults.durationMs,
      runFolder: input.runFolder,
    };
    appendJsonLine(incompleteRunsFile, incompleteEntry);
    written.push('history/incomplete-runs.jsonl');
  }
  if (plan.appendHistory && entry) {
    appendJsonLine(summaryHistoryFile, entry);
    written.push('history/summary-history.jsonl');
  }
  if ((plan.appendHistory && entry) || recordIncomplete) {
    const keepDays = keptDays(input.env.KEEP_DAYS);
    const cutoff = new Date((input.now ?? new Date()).getTime() - keepDays * 86_400_000).toISOString().slice(0, 10);
    const kept = (folder: string) => path.posix.basename(folder).slice(0, 10) >= cutoff && existsSync(path.join(siteDir, folder, 'summary'));
    const href = (folder: string | undefined) => (folder !== undefined && kept(folder) ? `../${folder}/summary/` : null);
    const rows = readSummaryHistory(summaryHistoryFile).entries.map((run) => ({ entry: run, summaryHref: href(run.runFolder) }));
    const incomplete = readJsonLines(incompleteRunsFile, isIncompleteRunEntry).entries.map((run) => ({ entry: run, summaryHref: href(run.runFolder) }));
    write('regressions/index.html', renderRunsPage(rows, { summary: `${input.siteUrl}/latest/summary/`, coverage: `${input.siteUrl}/coverage/`, triage: `${input.siteUrl}/triage/`, bugs: `${input.siteUrl}/bugs/`, keepDays }, incomplete));
  }

  // 7b. The Bugs page: main's record of what the suite found and what got fixed.
  if (onMain) {
    write('bugs/index.html', renderBugsPage(input.bugs, parseDrift(input.env), {
      summary: `${input.siteUrl}/latest/summary/`, coverage: `${input.siteUrl}/coverage/`,
      regressions: `${input.siteUrl}/regressions/`, triage: `${input.siteUrl}/triage/`,
    }));
  }

  // 8. Latest: a full copy, so it never depends on a run folder that is later pruned.
  if (plan.updateLatest) {
    const latest = path.join(siteDir, 'latest');
    rmSync(latest, { recursive: true, force: true });
    cpSync(path.join(siteDir, input.runFolder), latest, { recursive: true });
    written.push('latest/');
  }

  // 9. Badges: readiness, and the critical flows (when a critical test ran; a complete run on main runs them all).
  if (plan.updateBadge) {
    write('badge/readiness.svg', renderBadge(verdict));
    if (critical !== null) write('badge/critical-flows.svg', renderCriticalBadge(critical));
  }

  return { verdict, plan, written };
}
