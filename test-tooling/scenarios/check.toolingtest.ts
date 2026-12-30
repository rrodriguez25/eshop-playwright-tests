import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runCheck, type CheckInput } from './check';
import { SCHEMA_FILE } from '../paths';
import { makeTempDir, writeTempFile } from '../test-support';

const ROW = {
  behaviour: 'x', screens: [], endpoints: ['GET /api/catalog/items'], kind: 'happy', source: 'existing-test',
  sourceNote: '', lastUpdated: '2026-11-26',
};

/** A temp repo with one module, one endpoint, the given rows and the given specs. */
function repo(rows: Record<string, unknown>[], specs: Record<string, string> = {}): CheckInput {
  const root = makeTempDir();
  const input: CheckInput = {
    repoRoot: root,
    modulesFile: writeTempFile('test-tooling/modules.json', {
      modules: [{ id: 'catalog', name: 'Catalog', prefix: 'CAT', screenSources: [], endpointPrefixes: ['/api/catalog'] }],
    }, root),
    scenariosDir: join(root, 'test-tooling/scenarios'),
    schemaFile: join(root, 'test-tooling/scenarios/scenario.schema.json'),
    screensFile: writeTempFile('test-tooling/inventory/screens.json', { items: [] }, root),
    endpointsFile: writeTempFile('test-tooling/inventory/endpoints.json', {
      items: [{ id: 'GET /api/catalog/items', method: 'GET', path: '/api/catalog/items', module: 'catalog', versions: ['1.0'], source: 'x' }],
    }, root),
    testsDir: join(root, 'tests'),
  };
  mkdirSync(input.scenariosDir, { recursive: true });
  mkdirSync(input.testsDir, { recursive: true });
  copyFileSync(SCHEMA_FILE, input.schemaFile);
  writeTempFile('catalog.scenarios.json', { module: 'catalog', prefix: 'CAT', scenarios: rows }, input.scenariosDir);
  for (const [file, source] of Object.entries(specs)) writeTempFile(file, source, root);
  return input;
}

const spec = (line: string) => `import { claims, test } from '../../fixtures/test';\n${line}\n`;
const errors = (input: CheckInput) => runCheck(input).problems.filter((p) => p.level === 'error');

const CRITICAL_ROW = { id: 'CAT-FX-BUY', status: 'active', ...ROW, critical: "Customers can't buy.", criticalName: 'Successful purchase' };
const criticalSpec = (tag: string, id: string) =>
  spec(`test.describe('Buying', { tag: ${tag} }, () => {\n  test('Catalog - Buys', claims('${id}', 'api'), async () => {});\n});`);

test('Scenario check - A critical row claimed by a @critical test passes', () => {
  const input = repo([CRITICAL_ROW], { 'tests/api/a.api.spec.ts': criticalSpec("['@catalog', '@critical']", 'CAT-FX-BUY') });

  assert.deepEqual(errors(input), []);
});

test('Scenario check - A critical row no @critical test claims fails, even when another test claims it', () => {
  const input = repo([CRITICAL_ROW], { 'tests/api/a.api.spec.ts': criticalSpec("'@catalog'", 'CAT-FX-BUY') });

  const found = errors(input);

  assert.equal(found.length, 1);
  assert.equal(found[0]?.where, 'catalog.scenarios.json CAT-FX-BUY');
  assert.match(found[0]?.message ?? '', /critical flow but no @critical test claims it/);
});

test('Scenario check - A @critical test that claims no critical row fails', () => {
  const input = repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW }], { 'tests/api/a.api.spec.ts': criticalSpec("['@catalog', '@critical']", 'CAT-READ-LIST') });

  const found = errors(input);

  assert.equal(found.length, 1);
  assert.equal(found[0]?.where, 'tests/api/a.api.spec.ts:3');
  assert.match(found[0]?.message ?? '', /tagged @critical but claims no critical row/);
});

test('Scenario check - A retired row marked critical fails', () => {
  const found = errors(repo([{ ...CRITICAL_ROW, status: 'retired' }]));

  assert.equal(found.length, 1);
  assert.match(found[0]?.message ?? '', /retired but marked critical/);
});

test('Scenario check - An empty critical is refused by the schema', () => {
  const found = errors(repo([{ ...CRITICAL_ROW, critical: '' }]));

  assert.ok(found.some((p) => /critical/.test(p.message)), JSON.stringify(found));
});

test('Scenario check - A critical row without a criticalName fails', () => {
  const { criticalName: _omitted, ...row } = CRITICAL_ROW;
  const found = errors(repo([row], { 'tests/api/a.api.spec.ts': criticalSpec("['@catalog', '@critical']", 'CAT-FX-BUY') }));

  assert.equal(found.length, 1);
  assert.equal(found[0]?.where, 'catalog.scenarios.json CAT-FX-BUY');
  assert.match(found[0]?.message ?? '', /is marked critical but has no criticalName/);
});

test('Scenario check - A criticalName on a row not marked critical fails', () => {
  const found = errors(repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW, criticalName: 'Browsing' }]));

  assert.equal(found.length, 1);
  assert.match(found[0]?.message ?? '', /has a criticalName but isn't marked critical/);
});

test('Scenario check - Unclaimed rows produce no problems', () => {
  const result = runCheck(repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW }]));

  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.obligations.map((o) => o.state), ['missing']);
});

test('Scenario check - Claim of an unknown id fails', () => {
  const input = repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW }], {
    'tests/api/a.api.spec.ts': spec("test('a', claims('CAT-READ-NOPE', 'api'), async () => {});"),
  });

  const found = errors(input);

  assert.equal(found.length, 1);
  assert.match(found[0]?.message ?? '', /CAT-READ-NOPE.*no catalog/);
  assert.equal(found[0]?.where, 'tests/api/a.api.spec.ts:2');
});

test('Scenario check - Claim of a retired row fails', () => {
  const input = repo([{ id: 'CAT-READ-OLD', status: 'retired', ...ROW }], {
    'tests/api/a.api.spec.ts': spec("test('a', claims('CAT-READ-OLD', 'api'), async () => {});"),
  });

  assert.match(errors(input)[0]?.message ?? '', /CAT-READ-OLD.*retired/);
});

test('Scenario check - Row owing nothing gets a warning', () => {
  const result = runCheck(repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW, endpoints: [] }]));

  assert.equal(result.problems.length, 1);
  assert.equal(result.problems[0]?.level, 'warning');
  assert.match(result.problems[0]?.message ?? '', /owes nothing/);
});

test('Scenario check - Claimed row is covered', () => {
  const input = repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW }], {
    'tests/api/a.api.spec.ts': spec("test('a', claims('CAT-READ-LIST', 'api'), async () => {});"),
  });

  const result = runCheck(input);

  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.obligations.map((o) => o.state), ['covered']);
});

test('Scenario check - Missing inventory file fails', () => {
  const input = repo([{ id: 'CAT-READ-LIST', status: 'active', ...ROW }]);
  rmSync(input.endpointsFile);

  assert.ok(errors(input).some((p) => /inventory:generate/.test(p.message)));
});
