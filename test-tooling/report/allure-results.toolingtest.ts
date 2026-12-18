import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeTempDir } from '../test-support';
import { labelAllureResult, labelAllureResults, type LabelContext } from './allure-results';

const CONTEXT: LabelContext = {
  areas: new Set(['@catalog', '@basket', '@suite']),
  tags: new Set(['@catalog', '@basket', '@suite', '@smoke', '@api-contract']),
  catalogFiles: new Map([['CAT', 'test-tooling/scenarios/catalog.scenarios.json']]),
  moduleByPrefix: new Map([['CAT', 'catalog'], ['BSK', 'basket']]),
  blobBase: 'https://github.com/o/r/blob/abc/',
};

function result(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    uuid: 'u1', name: 't', status: 'passed',
    labels: [{ name: 'tag', value: 'catalog' }, { name: 'tag', value: 'smoke' }, { name: 'tag', value: 'CAT-READ-LIST' }],
    links: [], steps: [], ...overrides,
  };
}

const knownBugStep = (status: string) => ({
  name: 'Open the item', status: 'passed',
  steps: [{ name: 'Known bug issue-2026-11-25-49350: A missing item returns 404', status, steps: [] }],
});

function labels(value: unknown): unknown {
  return typeof value === 'object' && value !== null && 'labels' in value ? value.labels : undefined;
}
function links(value: unknown): unknown {
  return typeof value === 'object' && value !== null && 'links' in value ? value.links : undefined;
}

test('Allure results - Module label from the area tag', () => {
  const labelled = labelAllureResult(result(), CONTEXT);

  assert.deepEqual(labels(labelled), [
    { name: 'tag', value: 'catalog' }, { name: 'tag', value: 'smoke' },
    { name: 'module', value: 'catalog' },
  ]);
});

test('Allure results - Module label comes from the claimed row', () => {
  const labelled = labelAllureResult(result({
    labels: [{ name: 'tag', value: 'catalog' }, { name: 'tag', value: 'basket' }, { name: 'tag', value: 'BSK-ADD' }],
  }), CONTEXT);

  assert.deepEqual(labels(labelled), [
    { name: 'tag', value: 'catalog' }, { name: 'tag', value: 'basket' },
    { name: 'module', value: 'basket' },
  ]);
});

test('Allure results - Only registered tags stay tags; claimed row ids become links instead', () => {
  const labelled = labelAllureResult(result({
    labels: [{ name: 'tag', value: 'catalog' }, { name: 'tag', value: 'CAT-READ-LIST' }, { name: 'tag', value: 'typo-tag' }, { name: 'suite', value: 's' }],
  }), CONTEXT);

  assert.deepEqual(labels(labelled), [{ name: 'tag', value: 'catalog' }, { name: 'suite', value: 's' }, { name: 'module', value: 'catalog' }]);
  assert.deepEqual(links(labelled), [{ name: 'CAT-READ-LIST', url: 'https://github.com/o/r/blob/abc/test-tooling/scenarios/catalog.scenarios.json', type: 'tms' }]);
});

test('Allure results - A passed test with a failed known-bug step gets the knownBug label', () => {
  const labelled = labelAllureResult(result({ steps: [knownBugStep('failed')] }), CONTEXT);

  assert.ok(Array.isArray(labels(labelled)));
  assert.deepEqual((labels(labelled) as unknown[]).at(-1), { name: 'knownBug', value: 'issue-2026-11-25-49350' });
});

test('Allure results - A failed test or a passed known-bug step gets no knownBug label', () => {
  const failed = labelAllureResult(result({ status: 'failed', steps: [knownBugStep('failed')] }), CONTEXT);
  const fixed = labelAllureResult(result({ steps: [knownBugStep('passed')] }), CONTEXT);

  for (const labelled of [failed, fixed]) {
    assert.ok(!JSON.stringify(labels(labelled)).includes('knownBug'));
  }
});

test('Allure results - Row tags become links to their catalog, the known bug to bugs.json', () => {
  const labelled = labelAllureResult(result({
    steps: [knownBugStep('failed')],
    labels: [{ name: 'tag', value: 'catalog' }, { name: 'tag', value: 'CAT-READ-LIST' }, { name: 'tag', value: 'ZZZ-READ-X' }],
  }), CONTEXT);

  assert.deepEqual(links(labelled), [
    { name: 'CAT-READ-LIST', url: 'https://github.com/o/r/blob/abc/test-tooling/scenarios/catalog.scenarios.json', type: 'tms' },
    { name: 'issue-2026-11-25-49350', url: 'https://github.com/o/r/blob/abc/data/bugs.json', type: 'issue' },
  ]);
});

test('Allure results - Labelling twice adds nothing', () => {
  const once = labelAllureResult(result({ steps: [knownBugStep('failed')] }), CONTEXT);

  assert.deepEqual(labelAllureResult(once, CONTEXT), once);
  assert.equal(labelAllureResult('not a result', CONTEXT), 'not a result');
});

test('Allure results - Every result file in the folders is rewritten', () => {
  const dir = makeTempDir();
  writeFileSync(join(dir, 'a-result.json'), JSON.stringify(result({ steps: [knownBugStep('failed')] })));
  writeFileSync(join(dir, 'b-result.json'), JSON.stringify(result()));
  writeFileSync(join(dir, 'c-container.json'), '{"children":[]}');

  const counts = labelAllureResults([dir], CONTEXT);

  assert.deepEqual(counts, { files: 2, knownBugs: 1 });
  assert.match(readFileSync(join(dir, 'b-result.json'), 'utf8'), /"name":"module","value":"catalog"/);
  assert.equal(readFileSync(join(dir, 'c-container.json'), 'utf8'), '{"children":[]}');
});

test('Allure results - A result file that is not JSON is skipped, the others still labelled', () => {
  const dir = makeTempDir();
  writeFileSync(join(dir, 'a-result.json'), '{"uuid":"trunc');
  writeFileSync(join(dir, 'b-result.json'), JSON.stringify(result()));

  const counts = labelAllureResults([dir], CONTEXT);

  assert.deepEqual(counts, { files: 1, knownBugs: 0 });
  assert.equal(readFileSync(join(dir, 'a-result.json'), 'utf8'), '{"uuid":"trunc');
  assert.match(readFileSync(join(dir, 'b-result.json'), 'utf8'), /"name":"module"/);
});
