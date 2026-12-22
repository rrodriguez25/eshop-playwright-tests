// Checks launch-files.mjs: one run's .sh, .notes.md and .cmd. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./launch-files.mjs', import.meta.url));

function launch(args, notes = '') {
  const dir = mkdtempSync(join(tmpdir(), 'loop-launch-'));
  const r = spawnSync(process.execPath, [script, ...args, '--dir', dir, '--date', '2026-12-11'], { encoding: 'utf8', input: notes });
  return { dir, code: r.status, out: r.stdout.trim().split('\n'), err: r.stderr };
}
function again(dir, args) {
  return spawnSync(process.execPath, [script, ...args, '--dir', dir, '--date', '2026-12-11'], { encoding: 'utf8', input: '' });
}

test('writes the .sh with its options, the notes, and a CRLF .cmd', () => {
  const r = launch(['write', 'basket', '--why', 'only the checkout rows', '--rows', 'BSK-CHECKOUT-*', '--max-rounds', '2'],
    'Ignore the flaky coupon dialog.\r\n');

  assert.equal(r.code, 0, r.err);
  const sh = readFileSync(join(r.dir, '2026-12-11-a-write-basket.sh'), 'utf8');
  assert.match(sh, /^#!\/usr\/bin\/env bash\n# Loop A, Write, basket\. Asked for on 2026-12-11: only the checkout rows\n/);
  assert.match(sh, /exec loop\/loop\.sh write basket \\\n {2}--rows 'BSK-CHECKOUT-\*' \\\n {2}--max-rounds 2 \\\n {2}--notes \.loop\/launch\/2026-12-11-a-write-basket\.notes\.md\n$/);
  assert.equal(readFileSync(join(r.dir, '2026-12-11-a-write-basket.notes.md'), 'utf8'), 'Ignore the flaky coupon dialog.\n');
  assert.equal(readFileSync(join(r.dir, '2026-12-11-a-write-basket.cmd'), 'utf8'), [
    '@echo off',
    'rem Loop A, Write, basket. Runs the launch script beside this file with Git Bash.',
    'call "%~dp0..\\..\\loop\\launch.cmd" "%~dpn0.sh"',
    '',
  ].join('\r\n'));
  assert.equal(r.out.length, 3);
  assert.match(r.out[2], /2026-12-11-a-write-basket\.cmd$/);
});

test('never overwrites: a second launch of the same run gets -2', () => {
  const args = ['mine', 'identity', '--why', 'logout and lockout'];
  const r = launch(args);

  const second = again(r.dir, args);

  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /2026-12-11-a-mine-identity-2\.cmd/);
  assert.match(readFileSync(join(r.dir, '2026-12-11-a-mine-identity-2.sh'), 'utf8'), /--notes \.loop\/launch\/2026-12-11-a-mine-identity-2\.notes\.md/);
  assert.equal(readFileSync(join(r.dir, '2026-12-11-a-mine-identity.notes.md'), 'utf8'), 'No notes: the run does what its mode and options say.\n');
});

test('quotes --rows for bash, and passes --local', () => {
  const r = launch(['harvest', 'catalog', '--why', 'one spec', '--rows', "tests/ui/it's*", '--local']);

  const sh = readFileSync(join(r.dir, '2026-12-11-a-harvest-catalog.sh'), 'utf8');
  assert.match(sh, /--rows 'tests\/ui\/it'\\''s\*' \\\n {2}--local \\\n/);
});

test('a wrong request writes nothing and exits 2', () => {
  for (const [args, message] of [
    [['refresh', 'catalog', '--why', 'x'], /mode must be one of write, mine, harvest/],
    [['mine', 'payments', '--why', 'x'], /unknown module 'payments'/],
    [['mine', 'catalog'], /--why needs one line/],
    [['mine', 'catalog', '--why', 'x', '--timeout', 'soon'], /--timeout must be a number/],
    [['mine', 'catalog', '--why', 'x', '--max-turns', '5'], /unknown option --max-turns/],
  ]) {
    const r = launch(args);

    assert.equal(r.code, 2, args.join(' '));
    assert.match(r.err, message);
    assert.deepEqual(readdirSync(r.dir), [], args.join(' '));
  }
  assert.ok(existsSync(script));
});

test('resume: writes a .sh that resumes the run, with its options, and a .cmd, but no notes', () => {
  const r = launch(['resume', '2026-12-15-001417-write-catalog', '--why', 'carry on after the usage limit', '--timeout', '180']);

  assert.equal(r.code, 0, r.err);
  const name = '2026-12-11-a-resume-2026-12-15-001417-write-catalog';
  const sh = readFileSync(join(r.dir, `${name}.sh`), 'utf8');
  assert.match(sh, /^#!\/usr\/bin\/env bash\n# Loop A, resume 2026-12-15-001417-write-catalog\. Asked for on 2026-12-11: carry on after the usage limit\n/);
  assert.match(sh, /exec loop\/loop\.sh --resume 2026-12-15-001417-write-catalog \\\n {2}--timeout 180\n$/);
  assert.equal(existsSync(join(r.dir, `${name}.notes.md`)), false);
  assert.match(readFileSync(join(r.dir, `${name}.cmd`), 'utf8'), /^@echo off\r\nrem Loop A, resume 2026-12-15-001417-write-catalog\./);
  assert.equal(r.out.length, 2);
});

test('resume: a run id that is not a Write run id is refused, writing nothing', () => {
  for (const id of ['2026-12-15-001417-mine-catalog', 'catalog', '']) {
    const r = launch(['resume', id, '--why', 'carry on']);

    assert.equal(r.code, 2, id);
    assert.deepEqual(readdirSync(r.dir), [], id);
  }
});

test('triage: writes b-triage files whose .sh runs loop-b.sh with the run and its notes', () => {
  const r = launch(['triage', '50908395776', '--why', 'the morning run failed', '--local', '--timeout', '90'], 'Clone on abc1234.\n');

  assert.equal(r.code, 0, r.err);
  const name = '2026-12-11-b-triage-50908395776';
  const sh = readFileSync(join(r.dir, `${name}.sh`), 'utf8');
  assert.match(sh, /^#!\/usr\/bin\/env bash\n# Loop B, triage of run 50908395776\. Asked for on 2026-12-11: the morning run failed\n/);
  assert.match(sh, /exec loop\/loop-b\.sh --run 50908395776 \\\n {2}--timeout 90 \\\n {2}--local \\\n {2}--notes \.loop\/launch\/2026-12-11-b-triage-50908395776\.notes\.md\n$/);
  assert.equal(readFileSync(join(r.dir, `${name}.notes.md`), 'utf8'), 'Clone on abc1234.\n');
  assert.match(readFileSync(join(r.dir, `${name}.cmd`), 'utf8'), /^@echo off\r\nrem Loop B, triage of run 50908395776\./);
  assert.equal(r.out.length, 3);
});

test("triage: a run id that isn't digits is refused, writing nothing", () => {
  for (const id of ['abc', '2026-12-15-001417-write-catalog', '']) {
    const r = launch(['triage', id, '--why', 'triage it']);

    assert.equal(r.code, 2, id);
    assert.deepEqual(readdirSync(r.dir), [], id);
  }
});

test('triage: --rows is refused, since Loop B triages a run, not rows', () => {
  const r = launch(['triage', '123', '--why', 'triage it', '--rows', 'CAT-*']);

  assert.equal(r.code, 2);
  assert.match(r.err, /--rows/);
});

test("resume: --rows is refused, since a resume keeps the run's own rows and notes", () => {
  const r = launch(['resume', '2026-12-15-001417-write-catalog', '--why', 'carry on', '--rows', 'CAT-*']);

  assert.equal(r.code, 2);
  assert.match(r.err, /--rows/);
});
