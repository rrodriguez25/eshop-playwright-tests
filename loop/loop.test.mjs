// Checks loop/loop.sh refuses to start from a Claude session. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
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

test('goes on to read its arguments when CLAUDECODE is unset', () => {
  const r = loop('');

  assert.equal(r.code, 2);
  assert.doesNotMatch(r.err, /Claude session/);
  assert.match(r.err, /Usage:/);
});
