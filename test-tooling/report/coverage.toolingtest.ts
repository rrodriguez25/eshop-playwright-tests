import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CheckResult } from '../scenarios/check';
import { computeObligations } from '../scenarios/obligations';
import { buildModuleReport } from '../scenarios/report';
import type { Claim } from '../scenarios/scan';
import type { CatalogFile, Inventory, ModuleEntry, ScenarioRow } from '../types';
import { computeCoverage, coverageStatus, percent } from './coverage';

const MODULES: ModuleEntry[] = [
  { id: 'catalog', name: 'Catalog', prefix: 'CAT', screenSources: [], endpointPrefixes: [] },
  { id: 'basket', name: 'Basket', prefix: 'BSK', screenSources: [], endpointPrefixes: [] },
];

const INVENTORY: Inventory = {
  screens: [
    { id: 'webapp:/', app: 'webapp', route: '/', module: 'catalog', name: 'Catalog', source: 'x' },
    { id: 'webapp:/item/:itemId', app: 'webapp', route: '/item/:itemId', module: 'catalog', name: 'Item', source: 'x' },
    { id: 'webapp:/cart', app: 'webapp', route: '/cart', module: 'basket', name: 'Cart', source: 'x' },
    { id: 'webapp:/hidden', app: 'webapp', route: '/hidden', module: 'catalog', name: 'Hidden', source: 'x', unreachable: 'Off as set up' },
  ],
  endpoints: [
    { id: 'GET /api/catalog/items', method: 'GET', path: '/api/catalog/items', module: 'catalog', versions: ['1.0'], source: 'x' },
    { id: 'GET /api/catalog/catalogtypes', method: 'GET', path: '/api/catalog/catalogtypes', module: 'catalog', versions: ['1.0'], source: 'x' },
    { id: 'GET /api/catalog/gone', method: 'GET', path: '/api/catalog/gone', module: 'catalog', versions: ['1.0'], source: 'x', unreachable: 'Never mapped' },
  ],
};

function row(id: string, overrides: Partial<ScenarioRow>): ScenarioRow {
  return {
    id, behaviour: `Behaviour of ${id}.`, screens: [], endpoints: [], kind: 'happy', source: 'existing-test',
    sourceNote: '', status: 'active', lastUpdated: '2026-12-14', ...overrides,
  };
}

function claim(id: string, layer: 'ui' | 'api', overrides: Partial<Claim> = {}): Claim {
  return { file: `tests/${layer}/a.spec.ts`, line: 3, title: `Suite › ${id}`, ids: [id], layer, knownBug: false, skipped: false, ...overrides };
}

function result(): CheckResult {
  const catalogs: CatalogFile[] = [
    { module: 'catalog', prefix: 'CAT', scenarios: [
      row('CAT-UI-HOME', { screens: ['webapp:/'] }),
      row('CAT-UI-ITEM', { screens: ['webapp:/item/:itemId'] }),
      row('CAT-READ-LIST', { endpoints: ['GET /api/catalog/items'] }),
      row('CAT-READ-TYPES', { endpoints: ['GET /api/catalog/catalogtypes'] }),
      row('CAT-READ-HIDDEN', { screens: ['webapp:/hidden'], endpoints: ['GET /api/catalog/gone'] }),
    ] },
    { module: 'basket', prefix: 'BSK', scenarios: [
      // A basket row that reaches the catalog's item page: the screen still counts for catalog.
      row('BSK-WRITE-ADD', { screens: ['webapp:/item/:itemId', 'webapp:/cart'] }),
    ] },
  ];
  const claims = [
    claim('CAT-UI-HOME', 'ui'),
    claim('CAT-READ-LIST', 'api'),
    claim('CAT-READ-TYPES', 'api', { knownBug: true }),
    claim('BSK-WRITE-ADD', 'ui'),
  ];
  return { problems: [], obligations: computeObligations(catalogs, claims), catalogs, modules: MODULES, inventory: INVENTORY, claims, unclaimed: [] };
}

test('Coverage - A screen is covered by a covered row in another module\'s catalog', () => {
  const coverage = computeCoverage(result(), '2026-12-14T04:00:00Z', 'abc1234');
  const catalog = coverage.modules.find((m) => m.id === 'catalog');

  const item = catalog?.screenItems.find((s) => s.id === 'webapp:/item/:itemId');
  assert.deepEqual(item, { id: 'webapp:/item/:itemId', covered: true, rows: ['BSK-WRITE-ADD'], tests: ['tests/ui/a.spec.ts:3 Suite › BSK-WRITE-ADD'] });
  assert.deepEqual(catalog?.screens, { covered: 2, total: 2 });
});

test('Coverage - Critical flows are the active rows marked critical; one whose only test is a known bug is blocked, one with no test missing', () => {
  const base = result();
  const catalogs = base.catalogs.map((c) => ({ ...c, scenarios: c.scenarios.map((r) =>
    r.id === 'CAT-READ-LIST' ? { ...r, critical: 'Shoppers see nothing', criticalName: 'Browsing the catalog' }
      : r.id === 'CAT-READ-TYPES' ? { ...r, critical: 'Filters vanish' }
        : r.id === 'CAT-UI-HOME' ? { ...r, critical: 'Retired risk', status: 'retired' as const }
          : r.id === 'CAT-UI-ITEM' ? { ...r, critical: 'Nobody sees an item' } : r) }));

  const critical = computeCoverage({ ...base, catalogs, obligations: computeObligations(catalogs, base.claims) }, 'd', 'c').critical;

  assert.deepEqual(critical?.map((f) => [f.id, f.module, f.risk, f.state]), [
    ['CAT-UI-ITEM', 'catalog', 'Nobody sees an item', 'missing'],
    ['CAT-READ-LIST', 'catalog', 'Shoppers see nothing', 'covered'],
    ['CAT-READ-TYPES', 'catalog', 'Filters vanish', 'blocked'],
  ]);
  assert.equal(critical?.[1]?.name, 'Browsing the catalog', 'the short name the report pages show');
  assert.deepEqual(critical?.[1]?.tests, ['tests/api/a.spec.ts:3 Suite › CAT-READ-LIST']);
  assert.deepEqual(critical?.[2]?.tests, ['tests/api/a.spec.ts:3 Suite › CAT-READ-TYPES'], 'a blocked flow names the test that shows the bug');
});

test('Coverage - Unreachable items are left out', () => {
  const catalog = computeCoverage(result(), 'd', 'c').modules.find((m) => m.id === 'catalog');

  assert.deepEqual(catalog?.screenItems.map((s) => s.id), ['webapp:/', 'webapp:/item/:itemId']);
  assert.deepEqual(catalog?.endpointItems.map((e) => e.id), ['GET /api/catalog/items', 'GET /api/catalog/catalogtypes']);
});

test('Coverage - Scenarios combine UI and API and match scenarios:report', () => {
  const checked = result();
  const coverage = computeCoverage(checked, 'd', 'c');

  for (const module of coverage.modules) {
    const summary = buildModuleReport(module.id, checked).summary;
    assert.deepEqual(module.ui, { covered: summary.ui.covered, total: summary.ui.owed }, `${module.id} ui`);
    assert.deepEqual(module.api, { covered: summary.api.covered, total: summary.api.owed }, `${module.id} api`);
    assert.deepEqual(module.scenarios, { covered: summary.ui.covered + summary.api.covered, total: summary.ui.owed + summary.api.owed });
  }
});

test('Coverage - A blocked or missing row covers nothing', () => {
  const catalog = computeCoverage(result(), 'd', 'c').modules.find((m) => m.id === 'catalog');

  const types = catalog?.endpointItems.find((e) => e.id === 'GET /api/catalog/catalogtypes');
  assert.equal(types?.covered, false);
  assert.deepEqual(catalog?.endpoints, { covered: 1, total: 2 });
  assert.deepEqual(catalog?.rows, { covered: 2, total: 5 });
});

test('Coverage - Status thresholds', () => {
  assert.equal(coverageStatus({ covered: 8, total: 10 }), 'high');
  assert.equal(coverageStatus({ covered: 79, total: 100 }), 'moderate');
  assert.equal(coverageStatus({ covered: 5, total: 10 }), 'moderate');
  assert.equal(coverageStatus({ covered: 49, total: 100 }), 'low');
  assert.equal(coverageStatus({ covered: 0, total: 0 }), 'none');
  assert.equal(percent({ covered: 0, total: 0 }), null);
  assert.equal(percent({ covered: 1, total: 4 }), 0.25);
});

test('Coverage - Totals sum the modules', () => {
  const coverage = computeCoverage(result(), '2026-12-14T04:00:00Z', 'abc1234');

  assert.deepEqual(coverage.totals.screens, { covered: 3, total: 3 });
  assert.deepEqual(coverage.totals.endpoints, { covered: 1, total: 2 });
  assert.deepEqual(coverage.totals.rows, { covered: 3, total: 6 });
  assert.equal(coverage.measuredAt, '2026-12-14T04:00:00Z');
  assert.equal(coverage.commit, 'abc1234');
});
