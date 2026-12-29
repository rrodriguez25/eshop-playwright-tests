import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseTriageScores, renderTriagePage, type TriageScoreEntry } from './triage-page';

const LINKS = { summary: 'https://site/latest/summary/', coverage: 'https://site/coverage/', regressions: 'https://site/regressions/', bugs: 'https://site/bugs/' };

function entry(overrides: Partial<TriageScoreEntry> = {}): TriageScoreEntry {
  return {
    date: '2026-12-22T10:00:00Z', triagedRun: '100', runUrl: 'https://github.com/o/r/actions/runs/100',
    kindsRight: 3, exact: 2, showed: 3, pr: 'https://github.com/o/r/pull/80', ...overrides,
  };
}

test('Triage page - Lists every triaged run newest first, with its kinds and grouping as n/m', () => {
  const html = renderTriagePage([entry({ triagedRun: '100' }), entry({ triagedRun: '200', date: '2026-12-23T10:00:00Z', kindsRight: 2 })], LINKS);
  const rows = [...html.matchAll(/<tr data-run="(\d+)">([\s\S]*?)<\/tr>/g)];

  assert.deepEqual(rows.map((m) => m[1]), ['200', '100']);
  assert.match(rows[0]?.[2] ?? '', /<td>2026-12-23<\/td>.*<td class="num">2\/3<\/td><td class="num">2\/3<\/td>/s);
  assert.match(rows[1]?.[2] ?? '', /<td class="num">3\/3<\/td><td class="num">2\/3<\/td>/);
  assert.match(rows[1]?.[2] ?? '', /href="https:\/\/github\.com\/o\/r\/pull\/80"/);
});

test('Triage page - A run with no pull request says so', () => {
  const html = renderTriagePage([entry({ pr: null })], LINKS);

  assert.match(html, /no pull request/);
});

test('Triage page - A pull request value that is not an https link is not rendered as one', () => {
  const html = renderTriagePage([entry({ pr: 'javascript:alert(1)' })], LINKS);

  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /no pull request/);
});

test('Triage scores - The recording script refuses a pull request value that is not an https link', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/record-triage-score.ts', mkdtempSync(path.join(tmpdir(), 'triage-site-'))], {
    env: { ...process.env, RUN_ID: '1', RUN_URL: 'https://x/1', KINDS_RIGHT: '1', EXACT: '1', SHOWED: '1', PR: 'javascript:alert(1)' },
    encoding: 'utf8',
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PR must start with https:\/\//);
});

test('Triage page - No runs shows a placeholder', () => {
  assert.match(renderTriagePage([], LINKS), /No seeded run triaged yet/);
});

test('Triage page - Is a tab beside the other pages, marked current', () => {
  const html = renderTriagePage([], LINKS);

  assert.match(html, /<a href="https:\/\/site\/regressions\/">Regression runs<\/a>/);
  assert.match(html, /<a href="\.\/" aria-current="page">Loop B triage<\/a>/);
});

test('Triage page - Links the Bugs page', () => {
  assert.match(renderTriagePage([], LINKS), /<a href="https:\/\/site\/bugs\/">Bugs<\/a>/);
});

test('Triage page - Escapes what it shows', () => {
  const html = renderTriagePage([entry({ runUrl: 'https://x/"><script>' })], LINKS);

  assert.doesNotMatch(html, /"><script>/);
});

test('Triage scores - Parsing skips a malformed line and keeps the rest', () => {
  const text = `${JSON.stringify(entry())}\nnot json\n${JSON.stringify({ triagedRun: 'x' })}\n${JSON.stringify(entry({ triagedRun: '300' }))}\n`;

  assert.deepEqual(parseTriageScores(text).map((e) => e.triagedRun), ['100', '300']);
});
