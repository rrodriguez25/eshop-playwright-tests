// Checks scope.mjs: what a Mine or Harvest run may change before it's pushed.
// Each test builds a throwaway git repo in a temp folder. Run with `pnpm test:loop`.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./scope.mjs', import.meta.url));

const SPEC = `import { test, expect } from '../../fixtures/test';

test.describe('Login', () => {
  test('Login - Header shows Sign in when no one is logged in', async ({ homePage }) => {
    await expect(homePage.header.signInLink).toBeVisible();
  });
});
`;

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'loop-scope-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const put = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  git('init', '-q');
  git('config', 'user.email', 'loop-test@example.invalid');
  git('config', 'user.name', 'Loop test');
  git('config', 'core.autocrlf', 'false');
  put('tests/ui/login.ui.spec.ts', SPEC);
  put('test-tooling/scenarios/identity.scenarios.json', '{ "scenarios": [] }\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'change');
  };
  const check = (mode) => {
    const r = spawnSync(process.execPath, [script, mode, base], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout.trim() };
  };
  return { dir, put, commit, check, git };
}

test('mine: a catalog change passes', () => {
  const r = repo();
  r.put('test-tooling/scenarios/identity.scenarios.json', '{ "scenarios": [{ "id": "IDN-A" }] }\n');
  r.commit();

  assert.deepEqual(r.check('mine'), { code: 0, out: '' });
});

test('mine: any change outside test-tooling/scenarios is refused, specs included', () => {
  const r = repo();
  r.put('tests/ui/login.ui.spec.ts', SPEC.replace("test, expect", "claims, test, expect"));
  r.put('pages/new-page.ts', 'export {};\n');
  r.commit();

  const { code, out } = r.check('mine');

  assert.equal(code, 1);
  assert.match(out, /tests\/ui\/login\.ui\.spec\.ts: Mine may change only test-tooling\/scenarios\//);
  assert.match(out, /pages\/new-page\.ts: Mine may change only/);
});

test('harvest: adding claims() and its import passes, even when the line wraps', () => {
  const r = repo();
  r.put('tests/ui/login.ui.spec.ts', SPEC
    .replace('import { test, expect }', 'import { claims, test, expect }')
    .replace(
      "test('Login - Header shows Sign in when no one is logged in', async",
      "test(\n    'Login - Header shows Sign in when no one is logged in',\n    claims(['IDN-READ-SIGN-IN', 'IDN-READ-B'], 'ui'),\n    async",
    ));
  r.commit();

  assert.deepEqual(r.check('harvest'), { code: 0, out: '' });
});

test('harvest: a spec change beyond claims() is refused', () => {
  const r = repo();
  r.put('tests/ui/login.ui.spec.ts', SPEC
    .replace("async ({ homePage }) => {", "claims('IDN-A', 'ui'), async ({ homePage }) => {")
    .replace('toBeVisible()', 'toBeHidden()'));
  r.commit();

  const { code, out } = r.check('harvest');

  assert.equal(code, 1);
  assert.match(out, /login\.ui\.spec\.ts: changed more than claims\(\)/);
});

test('harvest: a new file under tests/ (a probe left behind) and a change elsewhere are refused', () => {
  const r = repo();
  r.put('tests/ui/zz-mining-probe.spec.ts', SPEC);
  r.put('fixtures/test.ts', 'export {};\n');
  r.commit();

  const { code, out } = r.check('harvest');

  assert.equal(code, 1);
  assert.match(out, /zz-mining-probe\.spec\.ts: Harvest may only edit existing specs, not add or delete one \(status A\)/);
  assert.match(out, /fixtures\/test\.ts: Harvest may change only/);
});

test('a change reverted by a later commit passes: only base to HEAD counts', () => {
  const r = repo();
  r.put('pages/new-page.ts', 'export {};\n');
  r.commit();
  rmSync(join(r.dir, 'pages'), { recursive: true });
  r.commit();

  assert.deepEqual(r.check('mine'), { code: 0, out: '' });
});
