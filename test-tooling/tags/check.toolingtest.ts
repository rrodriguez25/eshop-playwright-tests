import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTestTags } from './check';
import type { RegisteredTag } from './registry';
import type { TaggedTest } from './scan';
import type { ModuleEntry } from '../types';

const MODULES: ModuleEntry[] = [
  { id: 'catalog', name: 'Catalog', prefix: 'CAT', screenSources: [], endpointPrefixes: [] },
  { id: 'basket', name: 'Basket', prefix: 'BSK', screenSources: [], endpointPrefixes: [] },
];

const TAGS: RegisteredTag[] = [
  { tag: '@catalog', kind: 'area', module: 'catalog', description: 'Tests of the Catalog module.' },
  { tag: '@basket', kind: 'area', module: 'basket', description: 'Tests of the Basket module.' },
  { tag: '@suite', kind: 'area', description: 'The suite.' },
  { tag: '@smoke', kind: 'cross', description: 'Fast checks.' },
];

function tagged(overrides: Partial<TaggedTest>): TaggedTest {
  return {
    file: 'tests/api/a.api.spec.ts', line: 7, title: 'A › one', tags: ['@catalog'],
    claimedIds: [], insideDescribe: true, ownTag: false, ...overrides,
  };
}

function messages(test: TaggedTest): string[] {
  return checkTestTags([test], TAGS, MODULES).map((p) => p.message);
}

test('Tag check - One area tag and registered cross tags pass', () => {
  assert.deepEqual(checkTestTags([tagged({ tags: ['@catalog', '@smoke'], claimedIds: ['CAT-READ-LIST'] })], TAGS, MODULES), []);
});

test('Tag check - Problem names the test by file, line and title', () => {
  assert.deepEqual(checkTestTags([tagged({ tags: [] })], TAGS, MODULES)[0]?.where, 'tests/api/a.api.spec.ts:7 A › one');
});

test('Tag check - Unregistered tag is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@catalog', '@catalgo'] })), [
    "'@catalgo' is not a registered tag (test-tooling/tags/tags.json or a module in test-tooling/modules.json)",
  ]);
});

test('Tag check - Test with no area tag is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@smoke'] })), ['has no area tag: add one of @catalog, @basket, @suite']);
});

test('Tag check - Two area tags is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@catalog', '@basket'] })), [
    'has 2 area tags (@catalog, @basket): a test belongs to exactly one',
  ]);
});

test('Tag check - Claimed row of another module is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@basket'], claimedIds: ['BSK-ADD', 'CAT-READ-LIST'] })), [
    'claims CAT-READ-LIST of module catalog but is tagged @basket',
  ]);
});

test('Tag check - Suite test claiming a row is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@suite'], claimedIds: ['CAT-READ-LIST'] })), [
    '@suite tests check the suite, not eShop: they claim no rows',
  ]);
});

test('Tag check - Test outside any describe is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: [], insideDescribe: false })), [
    "is outside any test.describe: wrap it in its feature's describe, which carries the tags",
  ]);
});

test('Tag check - Tag on a test is a problem', () => {
  assert.deepEqual(messages(tagged({ ownTag: true })), [
    'has its own tag: tags go on the test.describe only, never on a test or in claims()',
  ]);
});

test('Tag check - Row of an unknown prefix is left to check:scenarios', () => {
  assert.deepEqual(messages(tagged({ claimedIds: ['ZZZ-READ-X'] })), []);
});
