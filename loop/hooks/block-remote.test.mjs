// Checks block-remote.mjs on commands it must refuse and commands it must let through.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const hook = fileURLToPath(new URL('./block-remote.mjs', import.meta.url));

function exitCode(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  return spawnSync(process.execPath, [hook], { input }).status;
}

const refused = [
  'git push',
  'git push origin HEAD',
  'git -C ../other push',
  'git --no-pager push',
  'pnpm typecheck && git push',
  'echo done; git remote -v',
  '(git push)',
  'gh pr create',
  'gh.exe pr list',
  'cd somewhere && gh api repos',
];
const allowed = [
  'git commit -m "push the fix"',
  'git add tests/push.spec.ts',
  'git status',
  'git log --oneline',
  'git diff origin/main...HEAD',
  'pnpm test',
  'echo ghost',
  'grep -n "gh" README.md',
];

for (const command of refused) {
  test(`refuses: ${command}`, () => assert.equal(exitCode(command), 2));
}
for (const command of allowed) {
  test(`allows: ${command}`, () => assert.equal(exitCode(command), 0));
}
