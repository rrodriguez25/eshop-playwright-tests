// Checks loop/loop.sh refuses to start from a Claude session, and refuses a --resume it can't carry on.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./loop.sh', import.meta.url));
// On Windows, `bash` on PATH may be WSL's; the loop runs on Git Bash.
const bash = process.env.CLAUDE_CODE_GIT_BASH_PATH
  || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');

function loop(claudeCode) {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  if (claudeCode) env.CLAUDECODE = claudeCode;
  // No arguments: without the refusal, loop.sh only prints its usage and exits 2.
  const r = spawnSync(bash, [script], { encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}

test('refuses to start when CLAUDECODE is set, before reading its arguments', () => {
  const r = loop('1');

  assert.equal(r.code, 2);
  assert.match(r.err, /refusing to start from a Claude session/);
  assert.doesNotMatch(r.err, /Usage:/);
});

// --resume is refused before anything runs: no lock, no preflight, no agent.
function resume(...args) {
  const env = { ...process.env, LOOP_RUNS_DIR: runsDir };
  delete env.CLAUDECODE;
  const r = spawnSync(bash, [script, '--resume', ...args], { encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}
const runsDir = mkdtempSync(join(tmpdir(), 'loop-runs-'));
function record(id, files) {
  mkdirSync(join(runsDir, id));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(runsDir, id, name), text);
}
record('2026-12-15-090000-mine-catalog', { 'run-info.tsv': 'run_id\t2026-12-15-090000-mine-catalog\nmode\tmine\nmodule\tcatalog\n' });
record('2026-12-15-091000-write-catalog', {
  'run-info.tsv': 'run_id\t2026-12-15-091000-write-catalog\nmode\twrite\nmodule\tcatalog\n',
  'stop.txt': 'Done: no row this run asked for is missing a test. 2 batch(es) passed review.\n',
});
record('2026-12-15-092000-write-catalog', {
  'run-info.tsv': 'run_id\t2026-12-15-092000-write-catalog\nmode\twrite\nmodule\tcatalog\n',
  'stop.txt': 'Stopped at batch-2-review-1: the call failed.\n',
});

test('--resume needs a run id', () => {
  const r = resume();

  assert.equal(r.code, 2);
  assert.match(r.err, /--resume needs a run id/);
});

test('--resume refuses a run with no record', () => {
  const r = resume('2026-12-15-000000-write-catalog');

  assert.equal(r.code, 2);
  assert.match(r.err, /No run record/);
});

test('--resume refuses a Mine run', () => {
  const r = resume('2026-12-15-090000-mine-catalog');

  assert.equal(r.code, 2);
  assert.match(r.err, /only Write runs can be resumed/);
});

test('--resume refuses a run that finished', () => {
  const r = resume('2026-12-15-091000-write-catalog');

  assert.equal(r.code, 2);
  assert.match(r.err, /already finished/);
});

test('--resume refuses a run with no state.tsv', () => {
  const r = resume('2026-12-15-092000-write-catalog');

  assert.equal(r.code, 2);
  assert.match(r.err, /no state\.tsv/);
});

test('--resume refuses a run whose worktree is gone', () => {
  record('2026-12-15-093000-write-catalog', {
    'run-info.tsv': 'run_id\t2026-12-15-093000-write-catalog\nmode\twrite\nmodule\tcatalog\n',
    'stop.txt': 'Stopped at batch-2-review-1: the call failed.\n',
    'state.tsv': 'batch\t2\nstep\twrite\n',
  });

  const r = resume('2026-12-15-093000-write-catalog');

  assert.equal(r.code, 2);
  assert.match(r.err, /worktree \.loop\/worktrees\/2026-12-15-093000-write-catalog is gone/);
});

test('goes on to read its arguments when CLAUDECODE is unset', () => {
  const r = loop('');

  assert.equal(r.code, 2);
  assert.doesNotMatch(r.err, /Claude session/);
  assert.match(r.err, /Usage:/);
});
