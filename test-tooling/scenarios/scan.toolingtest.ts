import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { layerOfSpec, scanSpecs } from './scan';
import { makeTempDir, writeTempFile } from '../test-support';

/** Writes the given specs into a temp repo and scans its tests/ folder. */
function scan(specs: Record<string, string>) {
  const root = makeTempDir();
  for (const [file, source] of Object.entries(specs)) writeTempFile(file, source, root);
  return scanSpecs(join(root, 'tests'), root);
}

const HEADER = "import { claims, test, expect } from '../../fixtures/test';\n";

test('Claims scan - Claim in a nested describe is found', () => {
  const { claims, problems } = scan({
    'tests/api/catalog.api.spec.ts': `${HEADER}
test.describe('Catalog API', () => {
  test.describe('GET /items', () => {
    test('filters by name prefix', claims(['CAT-READ-FILTER-NAME-PREFIX', 'CAT-READ-LIST'], 'api'), async () => {});
  });
});
`,
  });

  assert.deepEqual(problems, []);
  assert.deepEqual(claims, [{
    file: 'tests/api/catalog.api.spec.ts',
    line: 5,
    title: 'Catalog API › GET /items › filters by name prefix',
    ids: ['CAT-READ-FILTER-NAME-PREFIX', 'CAT-READ-LIST'],
    layer: 'api',
    knownBug: false,
    skipped: false,
  }]);
});

test('Claims scan - test.fail inside the body marks the claim knownBug', () => {
  const { claims } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
test('returns 400', claims('CAT-VAL-NAME', 'api'), async () => {
  test.fail(true, 'eShop bug: returns 500');
});
`,
  });

  assert.equal(claims[0]?.knownBug, true);
});

test('Claims scan - knownBug(...) call inside the body marks the claim knownBug', () => {
  const { claims } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
test('returns 400', claims('CAT-VAL-NAME', 'api'), async ({ catalog }) => {
  await knownBug('issue-2026-11-25-35712', async () => {
    await expect(catalog.create()).rejects.toThrow('-> 400');
  });
});
`,
  });

  assert.equal(claims[0]?.knownBug, true);
});

test('Claims scan - test.fail(title, claims(...), fn) marks the claim knownBug', () => {
  const { claims } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}test.fail('returns 400', claims('CAT-VAL-NAME', 'api'), async () => {});\n`,
  });

  assert.equal(claims[0]?.knownBug, true);
});

test('Claims scan - test.skip and test.fixme mark their claims skipped', () => {
  const { claims } = scan({
    'tests/ui/a.ui.spec.ts': `${HEADER}
test.skip('a', claims('CAT-UI-A', 'ui'), async () => {});
test.fixme('b', claims('CAT-UI-B', 'ui'), async () => {});
`,
  });

  assert.deepEqual(claims.map((c) => c.skipped), [true, true]);
});

test('Claims scan - Non-literal ids or layer are reported', () => {
  const { claims, problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
const ID = 'CAT-READ-A';
const LAYER = 'api';
test('a', claims([ID], 'api'), async () => {});
test('b', claims(['CAT-READ-B'], LAYER), async () => {});
`,
  });

  assert.equal(claims.length, 0);
  assert.equal(problems.filter((p) => p.level === 'error' && /string literals/.test(p.message)).length, 2);
});

test('Claims scan - claims call outside a test call is reported', () => {
  const { problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}const details = claims('CAT-READ-A', 'api');\ntest('a', details, async () => {});\n`,
  });

  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.level, 'error');
  assert.match(problems[0]?.message ?? '', /directly in a test/);
});

test('Claims scan - Layer that does not match the folder is reported', () => {
  const { problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}test('a', claims('CAT-READ-A', 'ui'), async () => {});\n`,
  });

  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? '', /'ui'.*tests\/api/);
});

test('Claims scan - Claim under tests/db or tests/preflight is reported', () => {
  const { problems } = scan({
    'tests/db/a.db.spec.ts': `${HEADER}test('a', claims('CAT-READ-A', 'api'), async () => {});\n`,
    'tests/preflight/a.preflight.ts': `${HEADER}test('a', claims('CAT-READ-A', 'ui'), async () => {});\n`,
  });

  assert.equal(problems.filter((p) => p.level === 'error' && /tests\/ui or tests\/api/.test(p.message)).length, 2);
});

test('Claims scan - Layer other than ui or api is reported', () => {
  const { problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}test('a', claims('CAT-READ-A', 'db'), async () => {});\n`,
  });

  assert.equal(problems.filter((p) => p.level === 'error' && /'db'/.test(p.message)).length, 1);
});

test('Claims scan - Describe whose title is a template literal is scanned', () => {
  const { claims, problems } = scan({
    'tests/ui/a.ui.spec.ts': `${HEADER}
const user = 'alice';
test.describe(\`Header as \${user}\`, () => {
  test('shows the name', claims('IDN-UI-HEADER-NAME', 'ui'), async () => {});
});
`,
  });

  assert.deepEqual(problems, []);
  assert.equal(claims[0]?.title, 'Header as ${user} › shows the name');
});

test('Claims scan - Tests in describe.skip and describe.fixme are skipped', () => {
  const { claims } = scan({
    'tests/ui/a.ui.spec.ts': `${HEADER}
test.describe.skip('off', () => { test('a', claims('CAT-UI-A', 'ui'), async () => {}); });
test.describe.fixme('broken', () => { test('b', claims('CAT-UI-B', 'ui'), async () => {}); });
`,
  });

  assert.deepEqual(claims.map((c) => c.skipped), [true, true]);
});

test('Claims scan - Tests after a describe-level test.skip or test.fixme are skipped', () => {
  const { claims } = scan({
    'tests/ui/a.ui.spec.ts': `${HEADER}
test.describe('x', () => {
  test.skip(process.platform === 'win32', 'not on Windows');
  test('a', claims('CAT-UI-A', 'ui'), async () => {});
});
test.describe('y', () => {
  test.fixme();
  test('b', claims('CAT-UI-B', 'ui'), async () => {});
});
`,
  });

  assert.deepEqual(claims.map((c) => c.skipped), [true, true]);
});

test('Claims scan - Tests after a describe-level test.fail are knownBug', () => {
  const { claims } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
test.describe('x', () => {
  test.fail(true, 'eShop bug: all of these fail');
  test('a', claims('CAT-VAL-A', 'api'), async () => {});
});
`,
  });

  assert.equal(claims[0]?.knownBug, true);
  assert.equal(claims[0]?.skipped, false);
});

test('Claims scan - test.skip and test.fixme inside the body mark the claim skipped', () => {
  const { claims } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
test('a', claims('CAT-READ-A', 'api'), async () => { test.skip(true, 'not yet'); });
test('b', claims('CAT-READ-B', 'api'), async () => { test.fixme(); });
`,
  });

  assert.deepEqual(claims.map((c) => c.skipped), [true, true]);
});

test('Claims scan - Skipped describe does not leak into its sibling', () => {
  const { claims } = scan({
    'tests/ui/a.ui.spec.ts': `${HEADER}
test.describe.skip('off', () => { test('a', claims('CAT-UI-A', 'ui'), async () => {}); });
test.describe('on', () => { test('b', claims('CAT-UI-B', 'ui'), async () => {}); });
`,
  });

  assert.deepEqual(claims.map((c) => c.skipped), [true, false]);
});

test('Claims scan - Claims in tests and describes with variable titles are read', () => {
  const { claims, problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}
const SUITE = 'Catalog';
const NAME = 'lists items';
test.describe(SUITE, () => {
  test(NAME, claims('CAT-READ-A', 'api'), async () => {});
});
`,
  });

  assert.deepEqual(problems, []);
  assert.equal(claims[0]?.title, 'SUITE › NAME');
});

test('Claims scan - Tests without claims are ignored', () => {
  const { claims, problems } = scan({
    'tests/api/a.api.spec.ts': `${HEADER}test('a', async () => {});\ntest('b', { tag: '@x' }, async () => {});\n`,
  });

  assert.deepEqual(claims, []);
  assert.deepEqual(problems, []);
});

test('Claims scan - Windows separators are normalised', () => {
  assert.equal(layerOfSpec('tests\\ui\\a.ui.spec.ts'), 'ui');
  assert.equal(layerOfSpec('tests/api/a.api.spec.ts'), 'api');
  assert.equal(layerOfSpec('tests/db/a.db.spec.ts'), null);
});

test('Claims scan - Tests under tests/ui and tests/api with no claims are listed as unclaimed', () => {
  const { unclaimed } = scan({
    'tests/api/catalog.api.spec.ts': `${HEADER}
test.describe('Catalog API', () => {
  test('claims a row', claims('CAT-READ-A', 'api'), async () => {});
  test('claims nothing', async () => {});
  test.fixme('skipped, claims nothing', async () => {});
});
`,
    'tests/preflight/auth.preflight.ts': `${HEADER}
test('not a layer a row can owe', async () => {});
`,
  });

  assert.deepEqual(unclaimed, [
    { file: 'tests/api/catalog.api.spec.ts', line: 5, title: 'Catalog API › claims nothing', layer: 'api', skipped: false },
    { file: 'tests/api/catalog.api.spec.ts', line: 6, title: 'Catalog API › skipped, claims nothing', layer: 'api', skipped: true },
  ]);
});
