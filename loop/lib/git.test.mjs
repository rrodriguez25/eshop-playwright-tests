// Checks check_worktree in git.sh, on a temp repo. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const lib = fileURLToPath(new URL('.', import.meta.url));
// On Windows, `bash` on PATH may be WSL's; the loop runs on Git Bash.
const bash = process.env.CLAUDE_CODE_GIT_BASH_PATH
  || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'loop-git-'));
  git(dir, 'init', '-q', '-b', 'loop/run');
  git(dir, 'config', 'user.email', 'loop@example.invalid');
  git(dir, 'config', 'user.name', 'loop test');
  writeFileSync(join(dir, '.gitignore'), '.env\n');
  writeFileSync(join(dir, 'kept.txt'), 'kept\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'start');
  return dir;
}

function checkWorktree(cwd, runDir, branch = 'loop/run') {
  const script = [
    `source '${join(lib, 'common.sh').replace(/\\/g, '/')}'`,
    `source '${join(lib, 'git.sh').replace(/\\/g, '/')}'`,
    'stop_run() { echo "STOP $*"; exit 1; }',
    `RUN_DIR='${runDir.replace(/\\/g, '/')}' RUN_BRANCH='${branch}'`,
    'check_worktree mine',
  ].join('\n');
  const r = spawnSync(bash, ['-c', script], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}

test('check_worktree: moves untracked files into leftovers/ and notes them; ignored files stay', () => {
  const dir = repo();
  const runDir = mkdtempSync(join(tmpdir(), 'loop-run-'));
  mkdirSync(join(dir, 'tests', 'ui'), { recursive: true });
  writeFileSync(join(dir, 'tests', 'ui', 'zz-mining-probe.spec.ts'), 'probe\n');
  writeFileSync(join(dir, '.env'), 'SECRET=1\n');

  const r = checkWorktree(dir, runDir);

  assert.equal(r.code, 0, r.out);
  assert.equal(existsSync(join(dir, 'tests', 'ui', 'zz-mining-probe.spec.ts')), false);
  assert.equal(readFileSync(join(runDir, 'leftovers', 'tests', 'ui', 'zz-mining-probe.spec.ts'), 'utf8'), 'probe\n');
  assert.equal(existsSync(join(dir, '.env')), true, 'gitignored files are the run\'s own, not leftovers');
  assert.match(readFileSync(join(runDir, 'notes.txt'), 'utf8'), /moved files the agent left untracked.*tests\/ui\/zz-mining-probe\.spec\.ts/);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('check_worktree: notes uncommitted changes to tracked files and leaves them', () => {
  const dir = repo();
  const runDir = mkdtempSync(join(tmpdir(), 'loop-run-'));
  writeFileSync(join(dir, 'kept.txt'), 'changed\n');

  const r = checkWorktree(dir, runDir);

  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(join(dir, 'kept.txt'), 'utf8'), 'changed\n');
  assert.match(readFileSync(join(runDir, 'attention.txt'), 'utf8'), /uncommitted changes.*kept\.txt/);
  assert.equal(existsSync(join(runDir, 'leftovers')), false);
});

test('check_worktree: a clean worktree notes nothing; another branch stops the run', () => {
  const dir = repo();
  const runDir = mkdtempSync(join(tmpdir(), 'loop-run-'));

  assert.equal(checkWorktree(dir, runDir).code, 0);
  assert.equal(existsSync(join(runDir, 'attention.txt')), false);
  assert.equal(existsSync(join(runDir, 'notes.txt')), false);

  const other = checkWorktree(dir, runDir, 'loop/other');
  assert.equal(other.code, 1);
  assert.match(other.out, /STOP Stopped after mine: the worktree is on loop\/run, not loop\/other/);
});
