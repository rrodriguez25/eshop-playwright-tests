// Checks triage-report.mjs: Loop B's report, the pull request's description and summary.md.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./triage-report.mjs', import.meta.url));

const ENV = 'Hooks › Webhooks - Delivered';
const BUG = 'Shop › Catalog - Price filter';
const OTHER = 'Shop › Identity - Sign-in link';

function runDir({ seeded = false, findings, score, stop = 'Done: triaged run 77.', write, failures = [ENV, BUG, OTHER] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'triage-report-'));
  mkdirSync(join(dir, 'evidence'));
  writeFileSync(join(dir, 'run-info.tsv'), [
    'run_id\t2026-12-22-100000-b-triage-77', 'triaged_run\t77', 'run_url\thttps://github.com/o/r/actions/runs/77',
    `failures\t${failures.length}`, 'eshop\trrodriguez25/eShop@1234567890abcdef', `seeded\t${seeded}`,
  ].join('\n'));
  writeFileSync(join(dir, 'evidence', 'run-results.json'), JSON.stringify({ tests: failures.map((title) => ({ title, outcome: 'unexpected', status: 'failed' })) }));
  writeFileSync(join(dir, 'triage.answer.json'), JSON.stringify({ status: 'done', summary: 'Three causes.', findings: findings ?? [
    { kind: 'environment', tests: [ENV], cause: 'The webhooks service stopped.', evidence: ['log:12 Finished'], confidence: 'medium' },
    { kind: 'eshop-bug', tests: [BUG], cause: 'The filter ignores the price.', evidence: ['Page.razor:9'], confidence: 'high', writer: 'Log it.', bug: { title: 'Price filter ignores price', priority: 'high', expected: '2 items', actual: '5 items', source: 'Page.razor:9' } },
    { kind: 'test-issue', tests: [OTHER], cause: 'The link was reworded.', evidence: ['Nav.razor:3'], confidence: 'low', writer: 'Update TEXTS.' },
  ] }));
  writeFileSync(join(dir, 'stop.txt'), stop);
  writeFileSync(join(dir, 'steps.tsv'), 'triage\tfailure-triager\ts1\tok\tdone\t1.5\t40\t600\t0\n');
  if (write) writeFileSync(join(dir, 'write.answer.json'), JSON.stringify(write));
  if (score) writeFileSync(join(dir, 'score.json'), JSON.stringify(score));
  return dir;
}
function report(dir) {
  const out = join(dir, 'report.md');
  const r = spawnSync(process.execPath, [script, 'body', dir, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(out, 'utf8');
}
const section = (md, heading) => md.split(/^### /m).find((s) => s.startsWith(heading)) ?? '';

test("after fix rounds, Needs attention and the checks come from the writer's last answer, each once", () => {
  const write = { status: 'done', summary: 'x', rows: [], added: [], bugs: [], todo: ['Edit the row by hand.'], checks: [{ command: 'pnpm typecheck (round 0)', result: '0 errors' }] };
  const dir = runDir({ write });
  writeFileSync(join(dir, 'review-1.answer.json'), JSON.stringify({ status: 'pass', summary: 'ok', findings: [], tests: [], checks: [{ command: 'pnpm check:tags', result: '0 errors' }] }));
  writeFileSync(join(dir, 'fix-1.answer.json'), JSON.stringify({ ...write, todo: ['Edit the row by hand.', 'Edit the row by hand.', 'Run check:seeded.'], checks: [{ command: 'pnpm typecheck', result: '0 errors' }] }));

  const md = report(dir);

  const attention = section(md, 'Needs attention');
  assert.equal(attention.match(/Edit the row by hand\./g)?.length, 1);
  assert.match(attention, /Run check:seeded\./);
  const checks = section(md, 'Checks and cost');
  assert.doesNotMatch(checks, /round 0/);
  assert.match(checks, /`pnpm typecheck`: 0 errors/);
  assert.match(checks, /`pnpm check:tags`: 0 errors/);
});

test('names the run triaged, with its eShop commit', () => {
  const md = report(runDir());

  assert.match(md, /\[Regression run 77\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/77\)/);
  assert.match(md, /rrodriguez25\/eShop@1234567/);
});

test('environment findings go to Needs attention as tasks for a person', () => {
  const md = report(runDir());

  assert.match(section(md, 'Needs attention'), /- \[ \] Environment: The webhooks service stopped\./);
  assert.match(section(md, 'Findings'), /Nothing changed: for a person/);
});

test("a logged bug's Expected, Actual and Source are sub-bullets of their own", () => {
  const write = { status: 'done', summary: 'x', rows: [], added: [], checks: [], bugs: [{ id: 'issue-2026-12-22-12345', title: 'Price filter ignores price', expected: '2 items', actual: '5 items', source: 'Page.razor:9' }] };

  const md = report(runDir({ write }));

  assert.match(section(md, 'Issues found'), /- issue-2026-12-22-12345: Price filter ignores price\n {2}- Expected: 2 items\n {2}- Actual: 5 items\n {2}- Source: Page\.razor:9/);
});

test('a failure no finding holds is named under Needs attention', () => {
  const findings = [{ kind: 'environment', tests: [ENV], cause: 'Stopped.', evidence: [], confidence: 'high' }];

  const md = report(runDir({ findings }));

  assert.match(section(md, 'Needs attention'), /In no finding.*Catalog - Price filter/s);
});

test("a finding naming a test that isn't a failure is named under Needs attention", () => {
  const findings = [{ kind: 'environment', tests: [ENV, BUG, OTHER, 'Shop › Catalog - Not a failure'], cause: 'Stopped.', evidence: [], confidence: 'high' }];

  const md = report(runDir({ findings }));

  assert.match(section(md, 'Needs attention'), /Not among the run's failures.*Catalog - Not a failure/s);
});

test('a finding naming tests by their short titles raises neither warning', () => {
  const findings = [{ kind: 'environment', tests: ['Webhooks - Delivered', 'Catalog - Price filter', 'Identity - Sign-in link'], cause: 'Stopped.', evidence: [], confidence: 'high' }];

  const md = report(runDir({ findings }));

  assert.doesNotMatch(md, /In no finding/);
  assert.doesNotMatch(md, /Not among the run's failures/);
});

test('low-confidence findings are flagged for a person', () => {
  assert.match(section(report(runDir()), 'Needs attention'), /Low confidence.*The link was reworded/s);
});

test("a seeded run shows the score, each fault, the faults that didn't show and the extras", () => {
  const score = {
    showed: 2, kindsRight: 1, exact: 1,
    faults: [
      { id: 'f-env', kind: 'environment', showed: true, failedTests: ['Webhooks - Delivered'], kindRight: true, groupingExact: true },
      { id: 'f-bug', kind: 'eshop-bug', showed: true, failedTests: ['Catalog - Price filter'], kindRight: false, groupingExact: false },
      { id: 'f-gone', kind: 'test-issue', showed: false, failedTests: [], kindRight: false, groupingExact: false },
    ],
    extra: [{ test: OTHER, kind: 'test-issue' }],
  };

  const md = report(runDir({ seeded: true, score }));

  const s = section(md, 'Score');
  assert.match(s, /kinds 1\/2, grouping 1\/2/);
  assert.match(s, /\| f-bug \| eshop-bug \| 1 \| no \| no \|/);
  assert.match(s, /f-gone.*didn't show/s);
  assert.match(s, /Extra.*Identity - Sign-in link.*test-issue/s);
});

test('a real run has no Score section', () => {
  assert.doesNotMatch(report(runDir()), /^### Score/m);
});

test("writer lists only test issues and eShop bugs, with the writer's instruction and the bug's fields", () => {
  const dir = runDir();

  const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /webhooks service stopped/);
  assert.match(r.stdout, /eshop-bug.*Catalog - Price filter.*Log it\..*--title "Price filter ignores price" --priority high.*--expected "2 items" --actual "5 items" --source "Page\.razor:9"/s);
  assert.match(r.stdout, /test-issue.*Identity - Sign-in link.*Update TEXTS\./s);
});

test('writer findings give the bugs:add command --found triage', () => {
  const dir = runDir();

  const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Log it: `pnpm bugs:add [^`]*--found triage/);
});

for (const [what, content] of [['malformed', '{ not json'], ['missing', null]]) {
  test(`writer fails when the triage answer is ${what}, rather than reporting nothing to do`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'triage-writer-'));
    if (content !== null) writeFileSync(join(dir, 'triage.answer.json'), content);

    const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

    assert.notEqual(r.status, 0);
    assert.equal(r.stdout, '');
  });
}

test("writer names a test issue's branch: out of date or unreliable", () => {
  const dir = runDir({ findings: [
    { kind: 'test-issue', testIssue: 'outdated', tests: [OTHER], cause: 'Reworded.', evidence: [], confidence: 'high', writer: 'Update TEXTS.' },
    { kind: 'test-issue', testIssue: 'unreliable', tests: [ENV], cause: 'Asserts before the list loads.', evidence: [], confidence: 'medium', writer: 'Wait for the list.' },
  ] });

  const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

  assert.match(r.stdout, /\*\*test-issue, out of date\*\*: Reworded\./);
  assert.match(r.stdout, /\*\*test-issue, unreliable\*\*: Asserts before the list loads\./);
});

test('writer marks a test issue that gives no branch, so the writer works it out', () => {
  const dir = runDir({ findings: [{ kind: 'test-issue', tests: [OTHER], cause: 'Reworded.', evidence: [], confidence: 'high' }] });

  const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

  assert.match(r.stdout, /\*\*test-issue, branch not given\*\*/);
});

test('writer prints nothing when every finding is environment', () => {
  const dir = runDir({ findings: [{ kind: 'environment', tests: [ENV], cause: 'Stopped.', evidence: [], confidence: 'high' }] });

  const r = spawnSync(process.execPath, [script, 'writer', join(dir, 'triage.answer.json')], { encoding: 'utf8' });

  assert.equal(r.stdout, '');
});

test('a run that stopped says so at the top', () => {
  const md = report(runDir({ stop: 'Stopped for a person: the clone is on the wrong commit.' }));

  assert.match(md.split('\n').slice(0, 6).join('\n'), /Stopped early.*wrong commit/);
});
