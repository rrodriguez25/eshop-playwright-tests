// Checks report.mjs: the batch and findings Markdown in prompts, and the run's report.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./report.mjs', import.meta.url));

function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}

const writer = {
  status: 'done',
  summary: 'Two rows about card types.',
  rows: [
    { id: 'ORD-READ-CARD-TYPES', result: 'covered', tests: ['Ordering - Card types are Amex, Visa and MasterCard'] },
    { id: 'ORD-VAL-X', result: 'blocked', tests: ['Ordering - X is refused'] },
    { id: 'ORD-FX-PAYMENT-FAILED', result: 'set-aside', tests: [], note: "One order's payment can't fail alone." },
  ],
  added: [{ file: 'api/ordering-api-service.ts', what: 'getCardTypes()' }],
  bugs: [{ id: 'issue-2026-12-10-12345', title: 'X is accepted', expected: '400', actual: '200', source: 'Ordering.API/Apis/OrdersApi.cs:120' }],
  checks: [{ command: 'pnpm typecheck', result: '0 errors' }],
  todo: ['Edit data/bugs.json: the title of issue-2026-12-10-12345.'],
  notes: ['The other card types use the same code.'],
  data: 'Each test creates a user, deleted at teardown.',
};
const review = (status, findings) => ({
  status,
  summary: 'Looks right.',
  findings,
  tests: [],
  checks: [{ command: 'pnpm exec playwright test tests/api/ordering.api.spec.ts --repeat-each=3', result: '6 passed' }],
});
const finding = { severity: 'should-fix', file: 'tests/api/ordering.api.spec.ts', line: 12, summary: 'Asserts an echoed value.', fix: 'Read it back.' };

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  const put = (name, value) => writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  put('run-info.tsv', 'run_id\t2026-12-10-1530-write-ordering\nmodule\tordering\nstarted\t2026-12-10 15:30\nrows\t-\n');
  put('batch-1-write.prompt.md', '…');
  put('batch-1-write.answer.json', { ...writer, summary: 'First version.' });
  put('batch-1-review-1.answer.json', review('changes-needed', [finding]));
  put('batch-1-fix-1.answer.json', { ...writer, disputed: [{ finding: 'Rename the test', why: 'The title follows §9.' }] });
  put('batch-1-review-2.answer.json', review('pass', [{ ...finding, severity: 'nit', summary: 'A long title.' }]));
  put('batch-1.outcome', 'passed\n');
  put('steps.tsv', [
    'batch-1-write\ttest-writer\ts1\tok\tdone\t1.5\t40\t600\t0',
    'batch-1-review-1\ttest-reviewer\ts2\tok\tchanges-needed\t0.5\t20\t300\t1',
  ].join('\n'));
  return { dir, put };
}

test('batch: a bug from an answer written before the separate fields keeps its evidence on one line', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'loop-report-')), 'w.json');
  writeFileSync(file, JSON.stringify({ ...writer, bugs: [{ id: 'issue-2026-12-10-12345', title: 'X is accepted', evidence: 'Expected 400, got 200.' }] }));

  assert.match(run('batch', file).out, /- issue-2026-12-10-12345: X is accepted\. Expected 400, got 200\.\n/);
});

test('batch: describes each row, what was added, bugs and checks', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'loop-report-')), 'w.json');
  writeFileSync(file, JSON.stringify(writer));

  const out = run('batch', file).out;

  assert.match(out, /^Two rows about card types\./);
  assert.match(out, /- ORD-READ-CARD-TYPES: covered, by "Ordering - Card types are Amex, Visa and MasterCard"/);
  assert.match(out, /- ORD-VAL-X: blocked by a known bug, by "Ordering - X is refused"/);
  assert.match(out, /- ORD-FX-PAYMENT-FAILED: set aside\. One order's payment can't fail alone\./);
  assert.match(out, /`api\/ordering-api-service\.ts`: getCardTypes\(\)/);
  assert.match(out, /- issue-2026-12-10-12345: X is accepted\n  - Expected: 400\n  - Actual: 200\n  - Source: Ordering\.API\/Apis\/OrdersApi\.cs:120/);
  assert.match(out, /`pnpm typecheck`: 0 errors/);
});

test('findings: numbered, with severity, place and fix; none says so', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'r.json'), JSON.stringify(review('changes-needed', [finding])));
  writeFileSync(join(dir, 'p.json'), JSON.stringify(review('pass', [])));

  assert.equal(
    run('findings', join(dir, 'r.json')).out,
    '1. **should-fix** `tests/api/ordering.api.spec.ts:12`: Asserts an echoed value. Fix: Read it back.',
  );
  assert.equal(run('findings', join(dir, 'p.json')).out, '(none)');
});

test('set-aside: prints the ids of rows set aside', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'loop-report-')), 'w.json');
  writeFileSync(file, JSON.stringify(writer));

  assert.equal(run('set-aside', file).out, 'ORD-FX-PAYMENT-FAILED');
});

test("body: uses the writer's last answer and the last review, and lists what needs attention", () => {
  const { dir, put } = runDir();
  put('stop.txt', 'Stopped for a person: batch 2 committed nothing and set no row aside.');
  put('attention.txt', 'After batch-1-write, the worktree had uncommitted changes.\n');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /^## Loop A, Write: ordering/);
  assert.match(body, /\*\*Batch 1\*\* \(passed; 2 review rounds\): Two rows about card types\./, "the writer's last answer");
  assert.doesNotMatch(body, /First version/);
  assert.match(body, /Bugs logged in `data\/bugs\.json`:\n- issue-2026-12-10-12345: X is accepted\n  - Expected: 400\n  - Actual: 200\n  - Source: Ordering\.API\/Apis\/OrdersApi\.cs:120\n/, 'Expected, Actual and Source each on a line of their own');
  assert.match(body, /Rows left blocked by a known bug:\n- ORD-VAL-X/);
  assert.match(body, /ORD-FX-PAYMENT-FAILED was set aside, unclaimed: One order's payment/);
  assert.match(body, /the writer disputed "Rename the test": The title follows §9\./);
  assert.match(body, /left by the passing review: \*\*nit\*\*/);
  assert.match(body, /After batch-1-write, the worktree had uncommitted changes\./);
  assert.match(body, /The run stopped early: Stopped for a person/);
  assert.match(body, /Batch 1, the reviewer's checks in its last round:\n- `pnpm exec playwright test/);
  assert.match(body, /\| batch-1-review-1 \| test-reviewer \| ok \(changes-needed\) \| \$0\.50 \| 20 \| 5 min \|/);
  assert.match(body, /Total: \$2\.00\./);
});

test('nits: numbers only the nits of a review, and prints nothing when it has none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'r.json'), JSON.stringify(review('pass', [{ ...finding, severity: 'nit', summary: 'A long title.' }, finding])));
  writeFileSync(join(dir, 'none.json'), JSON.stringify(review('pass', [finding])));

  assert.equal(run('nits', join(dir, 'r.json')).out, '1. **nit** `tests/api/ordering.api.spec.ts:12`: A long title. Fix: Read it back.');
  assert.equal(run('nits', join(dir, 'none.json')).out, '');
});

test('disputed: lists what the writer disputed and why, or says none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'w.json'), JSON.stringify({ ...writer, disputed: [{ finding: 'Use a number', why: 'The URL check reads a string.' }] }));
  writeFileSync(join(dir, 'none.json'), JSON.stringify(writer));

  assert.equal(run('disputed', join(dir, 'w.json')).out, '- "Use a number": The URL check reads a string.');
  assert.equal(run('disputed', join(dir, 'none.json')).out, '(none)');
});

test('body: after a nit round that passed, its answer describes the batch and only what is still open is listed', () => {
  const { dir, put } = runDir();
  put('batch-1-nits.answer.json', {
    ...writer,
    summary: 'Two rows about card types, nits fixed.',
    disputed: [{ finding: 'Use a number', why: 'The URL check reads a string.' }],
  });
  put('batch-1-nits-review.answer.json', review('pass', [{ ...finding, severity: 'nit', summary: 'A comment is stale.' }]));
  put('batch-1-nits.outcome', 'fixed\n');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /\*\*Batch 1\*\* \(passed; 2 review rounds; nits fixed and reviewed\): Two rows about card types, nits fixed\./);
  assert.doesNotMatch(body, /left by the passing review/, 'the fixed nits are no longer listed');
  assert.match(body, /- \[ \] Batch 1: the writer disputed a nit, "Use a number": The URL check reads a string\./);
  assert.match(body, /- \[ \] Batch 1, left by the nit review: \*\*nit\*\* .*A comment is stale\./);
  assert.match(body, /- Batch 1: the writer fixed the passing review's nits, and a review of just those fixes passed\./);
});

test('body: after a nit round that was dropped, the passing review\'s nits are listed with why', () => {
  const { dir, put } = runDir();
  put('batch-1-nits.answer.json', { ...writer, summary: 'Dropped version.' });
  put('batch-1-nits.outcome', "dropped: the nit review's verdict was changes-needed\n");

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /\(passed; 2 review rounds; nit fixes dropped\): Two rows about card types\./, 'the batch as it passed review');
  assert.doesNotMatch(body, /Dropped version/);
  assert.match(body, /- \[ \] Batch 1, left by the passing review: \*\*nit\*\* [^\n]*A long title\.\n  - Fix: Read it back\.\n/, 'the suggested fix on a line of its own');
  assert.doesNotMatch(body, /A long title\. Fix:/);
  assert.match(body, /the nit fixes were dropped, so its nits are listed as the review left them\. Why: the nit review's verdict was changes-needed/);
});

test('body: counts the tests the passed batches wrote, once each, with a count per batch', () => {
  const { dir, put } = runDir();
  put('batch-2-write.prompt.md', '…');
  put('batch-3-write.prompt.md', '…');
  put('batch-2-write.answer.json', {
    ...writer,
    rows: [
      { id: 'ORD-READ-CARD-NAMES', result: 'covered', tests: ['Ordering - Card types are Amex, Visa and MasterCard'] },
      { id: 'ORD-READ-Y', result: 'covered', tests: ['Ordering - Y is listed', 'Ordering - Y is sorted'] },
    ],
  });
  put('batch-2.outcome', 'passed\n');
  put('batch-3-write.answer.json', { ...writer, rows: [{ id: 'ORD-READ-Z', result: 'covered', tests: ['Ordering - Z'] }] });

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(
    body,
    /\*\*Tests written:\*\* 4 tests in 2 batches \(batch 1: 2, batch 2: 3\), claiming 4 rows\./,
    'the test batch 2 changed again counts once; batch 3 did not pass, so it is not counted',
  );
  assert.ok(body.indexOf('**Tests written:**') < body.indexOf('### Added'), 'the count sits above Added');
  assert.doesNotMatch(body, /stopped early/, 'a run still going, with no stop.txt, has not stopped');
});

test('body: before any batch passes, says no test is pushed yet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'run-info.tsv'), 'run_id\tr\nmodule\tbasket\n');

  run('body', dir, join(dir, 'report.md'));

  assert.match(readFileSync(join(dir, 'report.md'), 'utf8'), /\*\*Tests written:\*\* none pushed yet\./);
});

test('body: Needs attention groups what to fix or decide, what to do by hand and what to know', () => {
  const { dir, put } = runDir();
  put('stop.txt', 'Stopped at batch-2-review-1: the run\'s time limit ran out.');
  put('attention.txt', 'After batch-1-write, the worktree had uncommitted changes.\n');
  put('notes.txt', 'After batch-1-write, the run moved files the agent left untracked into its folder (leftovers/), out of the branch: x.spec.ts\n');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');
  const section = (title) => body.split(`#### ${title}\n\n`)[1]?.split('\n\n')[0] ?? '';

  const decide = section('Fix or decide before merging');
  assert.match(decide, /ORD-FX-PAYMENT-FAILED was set aside/);
  assert.match(decide, /the writer disputed "Rename the test"/);
  assert.match(decide, /left by the passing review: \*\*nit\*\*/);
  const todo = section('To do by hand');
  assert.match(todo, /^- \[ \] The run stopped early: Stopped at batch-2-review-1/, 'the early stop comes first');
  assert.match(todo, /Batch 1: Edit data\/bugs\.json/);
  assert.match(todo, /the worktree had uncommitted changes/);
  const know = section('Good to know');
  assert.match(know, /Batch 1: The other card types use the same code\./);
  assert.match(know, /Batch 1, test data: Each test creates a user, deleted at teardown\./);
  assert.match(know, /moved files the agent left untracked/);
  assert.doesNotMatch(todo + decide, /moved files the agent left untracked/);
  for (const line of `${decide}\n${todo}`.split('\n')) assert.match(line, /^- \[ \] |^  - Fix: /, 'items to act on are boxes to tick, a suggested fix on a line under its box');
  for (const line of know.split('\n')) assert.match(line, /^- (?!\[ \])/, 'information is a plain list');
});

test('body: a run that finished has no early-stop note, and one with no batch says nothing was added', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'run-info.tsv'), 'run_id\tr\nmodule\tbasket\n');
  writeFileSync(join(dir, 'stop.txt'), 'Done: no row this run asked for is missing a test.');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /### Added\n\nNothing yet\./);
  assert.match(body, /### Needs attention\n\nNothing\./);
  assert.doesNotMatch(body, /stopped early/);
});

test("body: a batch that stopped before passing review isn't reported as part of the pull request", () => {
  const { dir, put } = runDir();
  put('batch-2-write.prompt.md', '…');
  put('batch-2-write.answer.json', {
    ...writer,
    summary: 'Item pictures.',
    rows: [
      { id: 'CAT-READ-PICTURE', result: 'covered', tests: ['Catalog - Picture is served'] },
      { id: 'CAT-VAL-PICTURE-X', result: 'set-aside', tests: [], note: 'No file to serve.' },
    ],
    bugs: [{ id: 'issue-2026-12-15-99999', title: 'Picture bug', evidence: 'Seen live.' }],
    todo: ['Add a docs line about image bodies.'],
    notes: ['Only .webp files exist.'],
    data: 'Creates one item.',
  });
  put('stop.txt', "Stopped at batch-2-review-1: Claude's usage limit was reached (resets 4am).\n");
  const out = join(dir, 'report.md');

  run('body', dir, out);
  const text = readFileSync(out, 'utf8');

  assert.doesNotMatch(text, /\*\*Batch 2\*\*/);
  assert.doesNotMatch(text, /Item pictures|Picture bug|CAT-VAL-PICTURE-X|image bodies|Only \.webp|Creates one item/);
  assert.match(text, /- \[ \] Batch 2 isn't in this pull request \(not finished\): its commits stay in the run's worktree, and its notes are left out of this description\./);
});

test('body: a resumed run lists its earlier stops under the last one', () => {
  const { dir, put } = runDir();
  put('stops.txt', "2026-12-15 00:37 Stopped at batch-1-review-1: Claude's usage limit was reached (You've hit your 5-hour limit · resets 4am (America/Toronto)). Resume after the reset: loop/loop.sh --resume 2026-12-10-1530-write-ordering\n");
  put('stop.txt', 'Done: no row this run asked for is missing a test. 1 batch(es) passed review.\n');
  const out = join(dir, 'report.md');

  run('body', dir, out);
  const text = readFileSync(out, 'utf8');

  assert.match(text, /Done: no row this run asked for is missing a test\.[^\n]*\n\nEarlier stops, each resumed:\n- 2026-12-15 00:37 Stopped at batch-1-review-1: Claude's usage limit was reached/);
  assert.doesNotMatch(text, /The run stopped early/);
});

test('body: a run with no earlier stop has no Earlier stops line', () => {
  const { dir, put } = runDir();
  put('stop.txt', 'Done: no row this run asked for is missing a test. 1 batch(es) passed review.\n');
  const out = join(dir, 'report.md');

  run('body', dir, out);

  assert.doesNotMatch(readFileSync(out, 'utf8'), /Earlier stops/);
});

test('body, Mine: an Inventory section says what the regenerated inventory changed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  writeFileSync(join(dir, 'run-info.tsv'), 'run_id\tr2\nmode\tmine\nmodule\tidentity\n');
  writeFileSync(join(dir, 'mine.answer.json'), JSON.stringify({ status: 'done', summary: 'Rows.', rows: [], checks: [] }));
  writeFileSync(join(dir, 'inventory.md'), 'The run regenerated the inventory:\n\n- New screen `webapp:/user/profile` (identity)\n');
  writeFileSync(join(dir, 'stop.txt'), 'Done.');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /^## Loop A, Mine: identity/);
  assert.match(body, /### Inventory\n\nThe run regenerated the inventory:\n\n- New screen `webapp:\/user\/profile` \(identity\)\n\n### Rows added/);
});

test("body, Harvest: rows by kind, claims, tests left unclaimed and the run's checks, from the fix round's answer", () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-report-'));
  const put = (name, value) => writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  put('run-info.tsv', 'run_id\tr1\nmode\tharvest\nmodule\tidentity\nstarted\t2026-12-10 12:00\nrows\t-\n');
  put('harvest.answer.json', { status: 'done', summary: 'First try.', rows: [], checks: [] });
  put('harvest-fix.answer.json', {
    status: 'done',
    summary: 'Rows for the login tests.',
    rows: [
      { id: 'IDN-READ-SIGN-IN', kind: 'happy', behaviour: 'A visitor sees Sign in.' },
      { id: 'IDN-VAL-UNKNOWN-USER', kind: 'error', behaviour: 'An unknown user is refused.', suspected: true },
    ],
    kinds: [{ kind: 'regression', covers: 'None: no fixed Identity bug.' }],
    suspected: [{ row: 'IDN-VAL-UNKNOWN-USER', evidence: 'AccountController.cs:80', seen: 'a 200' }],
    claimed: [{ test: 'tests/ui/login.ui.spec.ts:62 Login - Header shows Sign in', rows: ['IDN-READ-SIGN-IN'] }],
    not_claimed: [{ test: 'tests/ui/login.ui.spec.ts:38 Login - logInAs switches', why: "Checks the suite's own login fixture." }],
    gaps: ['The logout screen has no observable state.'],
    checks: [{ command: 'pnpm typecheck', result: '0 errors' }],
  });
  put('checks.txt', 'Only the files harvest may change were changed.\n`pnpm typecheck`: 0 errors\n');
  put('stop.txt', 'Done: the rows and claims passed the run\'s checks and are in the pull request.');

  run('body', dir, join(dir, 'report.md'));
  const body = readFileSync(join(dir, 'report.md'), 'utf8');

  assert.match(body, /^## Loop A, Harvest: identity/);
  assert.match(body, /Rows for the login tests\./, "the fix round's answer");
  assert.doesNotMatch(body, /First try/);
  assert.match(body, /\*\*Merging this pull request approves the rows and the claims\.\*\*/);
  assert.match(body, /\*\*happy\*\* \(1\)\n\n- IDN-READ-SIGN-IN: A visitor sees Sign in\./);
  assert.match(body, /- IDN-VAL-UNKNOWN-USER \(suspected eShop bug\): An unknown user is refused\./);
  assert.match(body, /\*\*regression\*\* \(0\): None: no fixed Identity bug\./);
  assert.match(body, /### Tests claimed\n\n- tests\/ui\/login\.ui\.spec\.ts:62 Login - Header shows Sign in: IDN-READ-SIGN-IN/);
  assert.match(body, /Left unclaimed:\n- tests\/ui\/login\.ui\.spec\.ts:38 Login - logInAs switches: Checks the suite's own login fixture\./);
  assert.match(body, /IDN-VAL-UNKNOWN-USER: AccountController\.cs:80 Seen: a 200/);
  assert.match(body, /- Gap: The logout screen has no observable state\./);
  assert.match(body, /The run's own checks before pushing:\n- Only the files harvest may change were changed\./);
  assert.doesNotMatch(body, /stopped early/);
});
