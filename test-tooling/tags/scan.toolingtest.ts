import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanTags } from './scan';
import { makeTempDir, writeTempFile } from '../test-support';

/** Writes the given specs into a temp repo and scans its tests/ folder. */
function scan(specs: Record<string, string>) {
  const root = makeTempDir();
  for (const [file, source] of Object.entries(specs)) writeTempFile(file, source, root);
  return scanTags(join(root, 'tests'), root);
}

const HEADER = "import { claims, test } from '../../fixtures/test';\n";
const FILE = 'tests/api/a.api.spec.ts';

test('Tag scan - Describe tag string reaches the test', () => {
  const { tests, problems } = scan({ [FILE]: `${HEADER}
test.describe('A', { tag: '@catalog' }, () => {
  test('one', async () => {});
});
` });

  assert.deepEqual(problems, []);
  assert.deepEqual(tests, [{
    file: FILE, line: 4, title: 'A › one', tags: ['@catalog'], claimedIds: [], insideDescribe: true, ownTag: false,
  }]);
});

test('Tag scan - Array tags and nested describes combine', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test.describe('A', { tag: ['@ordering', '@api-contract'] }, () => {
  test.describe('B', { tag: '@smoke' }, () => {
    test('one', async () => {});
  });
});
` });

  assert.deepEqual(tests.map((t) => [t.title, t.tags, t.insideDescribe, t.ownTag]), [
    ['A › B › one', ['@ordering', '@api-contract', '@smoke'], true, false],
  ]);
});

test('Tag scan - Claimed row ids are read and are not tags', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test.describe('A', { tag: '@catalog' }, () => {
  test('one', claims(['CAT-READ-LIST'], 'api', { annotation: { type: 'x', description: 'y' } }), async () => {});
});
` });

  assert.deepEqual(tests.map((t) => [t.tags, t.claimedIds, t.ownTag]), [[['@catalog'], ['CAT-READ-LIST'], false]]);
});

test('Tag scan - A tag on the test or in claims() marks ownTag', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test.describe('A', { tag: '@catalog' }, () => {
  test('t', { tag: '@smoke' }, async () => {});
  test('u', claims('CAT-READ-LIST', 'api', { tag: '@smoke' }), async () => {});
});
` });

  assert.deepEqual(tests.map((t) => [t.title, t.tags, t.ownTag]), [
    ['A › t', ['@catalog'], true],
    ['A › u', ['@catalog'], true],
  ]);
});

test('Tag scan - Tests generated in a loop are each found', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test.describe('D', { tag: '@suite' }, () => {
  for (const k of ['a', 'b']) {
    test(\`t \${k}\`, async () => {});
  }
});
` });

  assert.deepEqual(tests.map((t) => [t.title, t.tags]), [['D › t ${k}', ['@suite']]]);
});

test('Tag scan - Top-level test is marked outside any describe', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test('t', async () => {});
` });

  assert.deepEqual(tests.map((t) => [t.title, t.tags, t.insideDescribe]), [['t', [], false]]);
});

test('Tag scan - Test in an untagged describe has empty tags', () => {
  const { tests } = scan({ [FILE]: `${HEADER}
test.describe('A', () => {
  test('one', async () => {});
});
` });

  assert.deepEqual(tests.map((t) => [t.tags, t.insideDescribe]), [[[], true]]);
});

test('Tag scan - Non-literal tag is a problem', () => {
  const { problems } = scan({ [FILE]: `${HEADER}
const TAG = '@catalog';
test.describe('A', { tag: TAG }, () => {
  test('one', async () => {});
});
` });

  assert.deepEqual(problems, [{
    level: 'error',
    where: `${FILE}:4`,
    message: 'tags must be string literals (or an array of them) so check:tags can read them',
  }]);
});

const UNREADABLE = 'details must be an object literal with plain keys (no variable, spread, shorthand or computed key) so check:tags can read its tags';

test('Tag scan - Describe details the scan cannot read are a problem', () => {
  const { problems } = scan({ [FILE]: `${HEADER}
const OPTS = { tag: '@basket' };
const tag = '@basket';
test.describe('A', { tag: '@catalog' }, () => {
  test.describe('spread', { ...OPTS }, () => {
    test('one', async () => {});
  });
  test.describe('variable', OPTS, () => {
    test('two', async () => {});
  });
  test.describe('shorthand', { tag }, () => {
    test('three', async () => {});
  });
});
` });

  assert.deepEqual(problems.map((p) => [p.where, p.message]), [
    [`${FILE}:6`, UNREADABLE],
    [`${FILE}:9`, UNREADABLE],
    [`${FILE}:12`, UNREADABLE],
  ]);
});

test('Tag scan - Test details the scan cannot read are a problem, claims() is not', () => {
  const { problems } = scan({ [FILE]: `${HEADER}
const OPTS = { tag: '@smoke' };
const DETAILS = { annotation: { type: 'x', description: 'y' } };
test.describe('A', { tag: '@catalog' }, () => {
  test('variable', OPTS, async () => {});
  test('spread', { ...OPTS }, async () => {});
  test('claims', claims('CAT-READ-LIST', 'api', DETAILS), async () => {});
});
` });

  assert.deepEqual(problems.map((p) => [p.where, p.message]), [
    [`${FILE}:6`, UNREADABLE],
    [`${FILE}:7`, UNREADABLE],
  ]);
});
