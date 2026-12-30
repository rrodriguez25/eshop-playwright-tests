import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const SCRIPT = path.join(__dirname, 'plan-scoped-tests.sh');
// On Windows, `bash` on PATH may be WSL's; the CI scripts run on Git Bash locally.
const BASH = process.env.CLAUDE_CODE_GIT_BASH_PATH
  || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');

/** A fake pnpm: `--only-changed` lists $FAKE_CHANGED tests, `--grep @smoke` lists 12. */
const FAKE_PNPM = `#!/usr/bin/env bash
if [[ " $* " == *" --only-changed"* ]]; then n=$FAKE_CHANGED
elif [[ " $* " == *" @smoke "* ]]; then n=12
else n=0; fi
echo "Total: $n tests in 1 file"
`;

/**
 * Runs the planner as a pull request whose branch changes `changed` on top of origin/main, with
 * --only-changed selecting `onlyChanged` tests. Returns what it wrote to GITHUB_OUTPUT.
 */
function planPullRequest(changed: string[], onlyChanged: number): Record<string, string> {
  const dir = mkdtempSync(path.join(tmpdir(), 'plan-scoped-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'base');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    for (const file of changed) {
      mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
      writeFileSync(path.join(dir, file), 'changed\n');
    }
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'change');

    const bin = path.join(dir, '.bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'pnpm'), FAKE_PNPM, { mode: 0o755 });
    const output = path.join(dir, '.output');
    writeFileSync(output, '');
    const run = spawnSync(BASH, ['-c', `export PATH="$(cygpath -u '${bin}' 2>/dev/null || echo '${bin}'):$PATH"; bash "$0"`, SCRIPT], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, EVENT: 'pull_request', BASE_REF: 'main', PR_NUMBER: '7', GITHUB_OUTPUT: output, FAKE_CHANGED: String(onlyChanged) },
    });
    assert.equal(run.status, 0, run.stderr);
    return Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map((line) => {
      const at = line.indexOf('=');
      return [line.slice(0, at), line.slice(at + 1)];
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('Scoped tests plan - A PR that changes only a spec runs --only-changed', () => {
  const out = planPullRequest(['tests/api/catalog.api.spec.ts'], 5);

  assert.deepEqual([out.only_changed, out.grep, out.shards, out.count], ['origin/main', '', '1', '5']);
});

test('Scoped tests plan - A PR that changes CI files and a spec runs --only-changed in 2 shards', () => {
  const out = planPullRequest(['.github/workflows/setup-eshop-tests.yml', 'tests/api/ordering.api.spec.ts'], 8);

  assert.deepEqual([out.only_changed, out.grep, out.shards, out.count], ['origin/main', '', '2', '8']);
});

test('Scoped tests plan - A PR that changes CI files and a shared helper runs the specs that import it', () => {
  const out = planPullRequest(['.github/scripts/write-ci-env.sh', 'helpers/api/ordering.ts'], 40);

  assert.deepEqual([out.only_changed, out.grep, out.shards, out.count], ['origin/main', '', '2', '40']);
});

test('Scoped tests plan - A PR that changes only CI files runs @smoke in 2 shards', () => {
  const out = planPullRequest(['.github/workflows/regression.yml'], 0);

  assert.deepEqual([out.only_changed, out.grep, out.shards, out.count], ['', '@smoke', '2', '12']);
});
