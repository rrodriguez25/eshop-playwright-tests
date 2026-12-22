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

// Blind mode (--blind): the failure-triager may read only its checkout and LOOP_BLIND_ROOTS, and
// nothing that could tell it what a seeded run planted (docs/loop-system.md, "Loop B").
const roots = 'C:\\runs\\r1\\evidence';
function blindExitCode(call) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: project, LOOP_BLIND_ROOTS: roots };
  return spawnSync(process.execPath, [hook, '--blind'], { input: JSON.stringify(call), env }).status;
}
const tool = (tool_name, tool_input) => ({ tool_name, tool_input, cwd: project });
const blindRefused = {
  'Read of the key in the main checkout': tool('Read', { file_path: 'C:\\GitHub\\suite\\docs\\seeded-faults.md' }),
  'Read of a file outside the checkout and the roots': tool('Read', { file_path: 'C:\\GitHub\\suite\\README.md' }),
  "Grep in eShop's clone": tool('Grep', { pattern: 'Continue', path: 'C:\\GitHub\\eShop' }),
  'Glob for the faults file': tool('Glob', { pattern: '**/*seeded-faults*' }),
  'Grep for the word seed': tool('Grep', { pattern: 'seed fault' }),
  'Read of the workflows': tool('Read', { file_path: `${project}\\.github\\workflows\\regression.yml` }),
  'git show of the key': bash('git show HEAD:data/seeded-faults.json'),
  'git log': bash('git log --oneline'),
  'git -C on the clone': bash('git -C /c/GitHub/eShop log -5'),
  'a command reading outside the checkout and the roots': bash('cat /c/GitHub/suite/docs/x.md'),
  'Read that climbs out of the roots with ..': tool('Read', { file_path: `${roots}\\..\\run.json` }),
  'Read that climbs out of the checkout with ..': tool('Read', { file_path: `${project}\\..\\..\\runs\\r0\\key.json` }),
  'Grep with a path that climbs out of the roots': tool('Grep', { pattern: 'Price', path: `${roots}\\..` }),
  'a relative Read that climbs out of the checkout': tool('Read', { file_path: '..\\..\\runs\\r0\\key.json' }),
  'Glob with an absolute pattern outside the roots': tool('Glob', { pattern: 'C:/GitHub/eShop/.git/**' }),
  'Glob with a pattern that climbs out with ..': tool('Glob', { pattern: '../../runs/*/key.json' }),
  'Grep with a glob that climbs out with ..': tool('Grep', { pattern: 'x', glob: '../**/*.json' }),
  'a command that climbs out with ..': bash('cat ../../runs/r0/key.json'),
  'a command with an absolute path that climbs out of the roots': bash('cat C:/runs/r1/evidence/../run.json'),
};
const blindAllowed = {
  'Read of evidence under the roots': tool('Read', { file_path: `${roots}\\failures.md` }),
  "Grep in eShop's snapshot under the roots": tool('Grep', { pattern: 'Price filter', path: `${roots}\\eshop\\src` }),
  'Read of a spec in the checkout': tool('Read', { file_path: `${project}\\tests\\ui\\catalog.ui.spec.ts` }),
  'Grep with no path (the checkout)': tool('Grep', { pattern: 'priceFilter' }),
  "Read of eShop's own seed data": tool('Read', { file_path: `${roots}\\eshop\\src\\Catalog.API\\Infrastructure\\CatalogContextSeed.cs` }),
  'a relative Read inside the checkout': tool('Read', { file_path: 'tests\\ui\\catalog.ui.spec.ts' }),
  'Glob with a relative pattern': tool('Glob', { pattern: 'tests/**/*.spec.ts' }),
  'rerunning a failing test': bash('pnpm exec playwright test tests/ui/catalog.ui.spec.ts --grep "Price filter"'),
};
for (const [name, call] of Object.entries(blindRefused)) {
  test(`blind refuses: ${name}`, () => assert.equal(blindExitCode(call), 2));
}
for (const [name, call] of Object.entries(blindAllowed)) {
  test(`blind allows: ${name}`, () => assert.equal(blindExitCode(call), 0));
}
test('without --blind, reading the key stays allowed: Loop A is unchanged', () => {
  assert.equal(exitCode(tool('Read', { file_path: `${project}\\docs\\seeded-faults.md` })), 0);
});
