import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTagRegistry } from './registry';
import { writeTempFile } from '../test-support';
import type { ModuleEntry } from '../types';

const MODULES: ModuleEntry[] = [
  { id: 'catalog', name: 'Catalog', prefix: 'CAT', screenSources: [], endpointPrefixes: [] },
  { id: 'basket', name: 'Basket', prefix: 'BSK', screenSources: [], endpointPrefixes: [] },
];

function registry(tags: unknown) {
  return readTagRegistry(writeTempFile('tags.json', { about: 'x', tags }), MODULES);
}

const SUITE = { tag: '@suite', kind: 'area', description: 'The suite.' };
const SMOKE = { tag: '@smoke', kind: 'cross', description: 'Fast checks.' };

test('Tag registry - Module tags come first, then tags.json', () => {
  const { tags, problems } = registry([SUITE, SMOKE]);

  assert.deepEqual(problems, []);
  assert.deepEqual(tags, [
    { tag: '@catalog', kind: 'area', module: 'catalog', description: 'Tests of the Catalog module.' },
    { tag: '@basket', kind: 'area', module: 'basket', description: 'Tests of the Basket module.' },
    SUITE,
    SMOKE,
  ]);
});

test('Tag registry - Tag not in kebab case after @ is a problem', () => {
  const { problems } = registry([{ ...SMOKE, tag: '@Smoke' }]);

  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? '', /'@Smoke' must be @ followed by lowercase words joined by dashes/);
});

test('Tag registry - Kind other than area or cross is a problem', () => {
  const { problems } = registry([{ ...SMOKE, kind: 'layer' }]);

  assert.match(problems[0]?.message ?? '', /'@smoke' kind must be area or cross/);
});

test('Tag registry - Tag clashing with a module tag is a problem', () => {
  const { problems } = registry([{ ...SMOKE, tag: '@catalog' }]);

  assert.match(problems[0]?.message ?? '', /'@catalog' is already the tag of module catalog/);
});

test('Tag registry - Duplicate tag is a problem', () => {
  const { problems } = registry([SMOKE, SMOKE]);

  assert.match(problems[0]?.message ?? '', /'@smoke' is listed twice/);
});

test('Tag registry - Entry missing a description is a problem', () => {
  const { problems } = registry([{ tag: '@smoke', kind: 'cross' }]);

  assert.match(problems[0]?.message ?? '', /tag 0 needs tag, kind and description \(strings\)/);
});
