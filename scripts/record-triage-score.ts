// Records one Loop B triage score on the report site: appends it to history/triage-scores.jsonl
// and rebuilds triage/index.html (test-tooling/report/triage-page.ts). Run by the Record triage
// score workflow, which loop/loop-b.sh starts after triaging a seeded-faults run.
//
//   pnpm exec tsx scripts/record-triage-score.ts <site-dir>
//
// The entry comes from the environment: RUN_ID, RUN_URL, KINDS_RIGHT, EXACT, SHOWED and PR (empty
// when the run opened no pull request).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { appendJsonLine } from '../test-tooling/report/history';
import { parseTriageScores, renderTriagePage, type TriageScoreEntry } from '../test-tooling/report/triage-page';

function count(name: string): number {
  const value = Number(process.env[name]);
  if (!Number.isInteger(value) || value < 0) throw new Error(`record-triage-score: ${name} must be a whole number, not '${process.env[name] ?? ''}'`);
  return value;
}

const siteDir = process.argv[2];
if (!siteDir) throw new Error('usage: record-triage-score.ts <site-dir>');
const runId = process.env.RUN_ID ?? '';
if (!/^\d+$/.test(runId)) throw new Error(`record-triage-score: RUN_ID must be a run id, not '${runId}'`);

const prValue = process.env.PR ?? '';
if (prValue && !prValue.startsWith('https://')) throw new Error(`record-triage-score: PR must start with https://, not '${prValue}'`);

const entry: TriageScoreEntry = {
  date: new Date().toISOString(),
  triagedRun: runId,
  runUrl: process.env.RUN_URL ?? '',
  kindsRight: count('KINDS_RIGHT'),
  exact: count('EXACT'),
  showed: count('SHOWED'),
  pr: process.env.PR ? process.env.PR : null,
};
if (entry.kindsRight > entry.showed || entry.exact > entry.showed) throw new Error('record-triage-score: KINDS_RIGHT and EXACT are at most SHOWED');

const historyFile = path.join(siteDir, 'history', 'triage-scores.jsonl');
appendJsonLine(historyFile, entry);
const entries = parseTriageScores(existsSync(historyFile) ? readFileSync(historyFile, 'utf8') : '');
mkdirSync(path.join(siteDir, 'triage'), { recursive: true });
writeFileSync(path.join(siteDir, 'triage', 'index.html'),
  renderTriagePage(entries, { summary: '../latest/summary/', coverage: '../coverage/', regressions: '../regressions/', bugs: '../bugs/' }));
console.log(`Recorded run ${runId}: kinds ${entry.kindsRight}/${entry.showed}, grouping ${entry.exact}/${entry.showed}`);
