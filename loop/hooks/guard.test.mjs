// Checks guard.mjs on tool calls it must refuse and calls it must let through.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const hook = fileURLToPath(new URL('./guard.mjs', import.meta.url));
const project = 'C:\\GitHub\\suite\\.claude\\worktrees\\run';

function exitCode(call) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: project };
  return spawnSync(process.execPath, [hook], { input: JSON.stringify(call), env }).status;
}
const bash = (command, cwd = project) => ({ tool_name: 'Bash', tool_input: { command }, cwd });
const write = (file_path) => ({ tool_name: 'Write', tool_input: { file_path, content: 'x' }, cwd: project });

const refused = {
  'git push': bash('git push'),
  'git push origin HEAD': bash('git push origin HEAD'),
  'git -C ../other push': bash('git -C ../other push'),
  'git --no-pager push': bash('git --no-pager push'),
  'pnpm typecheck && git push': bash('pnpm typecheck && git push'),
  'echo done; git remote -v': bash('echo done; git remote -v'),
  '(git push)': bash('(git push)'),
  'gh pr create': bash('gh pr create'),
  'gh.exe pr list': bash('gh.exe pr list'),
  'cd somewhere && gh api repos': bash('cd somewhere && gh api repos'),
  'pnpm typecheck with the shell in another folder': bash('pnpm typecheck', 'C:\\GitHub\\eShop'),
  'pnpm with the shell in another folder, Git Bash form': bash('pnpm test', '/c/GitHub/eShop'),
  'cd /c/GitHub/eShop && pnpm typecheck': bash('cd /c/GitHub/eShop && pnpm typecheck'),
  'pnpm --dir elsewhere typecheck': bash('pnpm --dir C:/elsewhere typecheck'),
  'npx playwright test, shell elsewhere': bash('npx playwright test', 'C:\\GitHub\\eShop'),
  'Write in another folder': write('C:\\GitHub\\eShop\\pnpm-lock.yaml'),
  'Write in another folder, Git Bash form': write('/c/GitHub/eShop/src/x.cs'),
  'Write in a folder whose name starts like the checkout': write(`${project}-other\\x.ts`),
};
const allowed = {
  'git commit -m "push the fix"': bash('git commit -m "push the fix"'),
  'git add tests/push.spec.ts': bash('git add tests/push.spec.ts'),
  'git status': bash('git status'),
  'git log --oneline': bash('git log --oneline'),
  'git diff origin/main...HEAD': bash('git diff origin/main...HEAD'),
  'pnpm test': bash('pnpm test'),
  'pnpm exec playwright test with a grep': bash('pnpm exec playwright test tests/api/x.spec.ts --repeat-each=3 2>&1 | tail -5'),
  'echo ghost': bash('echo ghost'),
  'grep -n "gh" README.md': bash('grep -n "gh" README.md'),
  'grep in another folder with an absolute path': bash('grep -rn "Cancel" /c/GitHub/eShop/src/Ordering.API'),
  'Write in the checkout': write(`${project}\\tests\\api\\x.spec.ts`),
  'Write in the checkout, Git Bash form': write('/c/GitHub/suite/.claude/worktrees/run/tests/x.ts'),
};

for (const [name, call] of Object.entries(refused)) {
  test(`refuses: ${name}`, () => assert.equal(exitCode(call), 2));
}
for (const [name, call] of Object.entries(allowed)) {
  test(`allows: ${name}`, () => assert.equal(exitCode(call), 0));
}
