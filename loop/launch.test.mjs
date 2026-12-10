// Checks loop/launch.cmd: it runs a launch script with Git Bash (not WSL's bash), from the
// script's own folder, and passes its exit code back. Windows only. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const windows = process.platform === 'win32';
const launcher = fileURLToPath(new URL('./launch.cmd', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'loop-launch-'));

// cmd /s /c strips the outer quotes and runs the rest as typed, so paths with spaces stay whole.
function launch(scriptArg, env = {}) {
  const line = scriptArg === undefined ? `""${launcher}""` : `""${launcher}" "${scriptArg}""`;
  const r = spawnSync('cmd.exe', ['/d', '/s', '/c', line], {
    cwd: root,
    encoding: 'utf8',
    windowsVerbatimArguments: true,
    env: { ...process.env, ...env },
  });
  return { code: r.status, out: r.stdout.trim() };
}

function launchScript(folderName, body) {
  const folder = join(root, folderName);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, 'run.sh');
  writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
  return { folder, file };
}

test('runs the script with Git Bash, from its folder, and returns its exit code', { skip: !windows }, () => {
  const { folder, file } = launchScript('launch (copy) dir', 'echo "$(uname -o)|$(pwd -W)"; exit 7');

  const r = launch(file);

  assert.equal(r.code, 7);
  assert.equal(r.out, `Msys|${folder.replaceAll('\\', '/')}`, 'expected Git Bash (Msys), not WSL');
});

test('a path relative to the current folder works', { skip: !windows }, () => {
  launchScript(join('relative', 'launch'), 'uname -o; exit 3');

  const r = launch(join('relative', 'launch', 'run.sh'));

  assert.equal(r.code, 3);
  assert.equal(r.out, 'Msys');
});

test('falls back to finding Git Bash when CLAUDE_CODE_GIT_BASH_PATH points nowhere', { skip: !windows }, () => {
  const { file } = launchScript('fallback', 'uname -o');

  const r = launch(file, { CLAUDE_CODE_GIT_BASH_PATH: join(root, 'missing', 'bash.exe') });

  assert.equal(r.code, 0);
  assert.equal(r.out, 'Msys');
});

test('without a script prints usage and exits 2', { skip: !windows }, () => {
  const r = launch(undefined);

  assert.equal(r.code, 2);
  assert.match(r.out, /^Usage: loop\\launch\.cmd/);
});

test('a missing script is reported and exits 2', { skip: !windows }, () => {
  const r = launch(join(root, 'nope.sh'));

  assert.equal(r.code, 2);
  assert.match(r.out, /Launch script not found/);
});
