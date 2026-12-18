import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTestTags, checkWorkflowTags } from './check';
import type { RegisteredTag } from './registry';
import type { TaggedTest } from './scan';
import type { WorkflowInput } from './workflow';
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

test('Tag check - Owner first with other module tags passes', () => {
  assert.deepEqual(messages(tagged({ tags: ['@catalog', '@basket', '@smoke'], claimedIds: ['CAT-READ-LIST'] })), []);
});

test('Tag check - Several area tags with no claimed row is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@catalog', '@basket'] })), [
    'has 2 area tags (@catalog, @basket) but claims no rows: a test that claims none has exactly one',
  ]);
});

test('Tag check - Owner not first is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@basket', '@catalog'], claimedIds: ['CAT-READ-LIST'] })), [
    "claims CAT-READ-LIST of module catalog but its first area tag is @basket: the owner's tag comes first",
  ]);
});

test('Tag check - Claimed rows of two modules is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@basket', '@catalog'], claimedIds: ['BSK-ADD', 'CAT-READ-LIST'] })), [
    "claims CAT-READ-LIST of module catalog but its first area tag is @basket: the owner's tag comes first",
  ]);
});

test('Tag check - Suite with a module tag is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@suite', '@catalog'] })), ['@suite never combines with a module tag']);
});

test('Tag check - Claimed row of another module is a problem', () => {
  assert.deepEqual(messages(tagged({ tags: ['@basket'], claimedIds: ['BSK-ADD', 'CAT-READ-LIST'] })), [
    "claims CAT-READ-LIST of module catalog but its first area tag is @basket: the owner's tag comes first",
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

const WHERE = '.github/workflows/scoped-tests.yml';

/** A checkbox exactly as the registry wants it for `tag`. */
function checkbox(tag: RegisteredTag): WorkflowInput {
  return {
    id: tag.tag.slice(1), description: tag.tag, type: 'boolean',
    default: tag.tag === '@smoke' ? 'true' : 'false', comment: tag.description, line: 1,
  };
}

const OTHER: WorkflowInput = { id: 'other', description: 'Optional.', type: 'string', default: '', comment: null, line: 99 };
const ALL = TAGS.map(checkbox);

function workflowMessages(inputs: WorkflowInput[]): string[] {
  return checkWorkflowTags(inputs, TAGS, WHERE).map((p) => p.message);
}

function changed(id: string, change: Partial<WorkflowInput>): WorkflowInput[] {
  return ALL.map((i) => (i.id === id ? { ...i, ...change } : i));
}

test('Workflow tags - Matching checkboxes pass', () => {
  assert.deepEqual(workflowMessages([...ALL, OTHER]), []);
});

test('Workflow tags - Registered tag without a checkbox', () => {
  assert.deepEqual(workflowMessages(ALL.filter((i) => i.id !== 'basket')), [
    "'@basket' has no checkbox: add input 'basket' (description '@basket')",
  ]);
});

test('Workflow tags - Checkbox without a registered tag', () => {
  const contract: WorkflowInput = { id: 'contract', description: '@contract', type: 'boolean', default: 'false', comment: null, line: 5 };
  assert.deepEqual(workflowMessages([...ALL, contract]), [
    "input 'contract' is not a registered tag (@contract); remove it or register the tag",
  ]);
});

test('Workflow tags - Wrong description', () => {
  assert.deepEqual(workflowMessages(changed('smoke', { description: '@smoke checks' })), [
    "input 'smoke' description must be '@smoke'",
  ]);
});

test('Workflow tags - Wrong or missing comment', () => {
  assert.deepEqual(workflowMessages(changed('smoke', { comment: null })), [
    "input 'smoke' needs the comment '# Fast checks.' directly above it",
  ]);
});

test('Workflow tags - Not boolean', () => {
  assert.deepEqual(workflowMessages(changed('smoke', { type: 'string' })), ["input 'smoke' must be type: boolean"]);
});

test('Workflow tags - Wrong default', () => {
  assert.deepEqual(workflowMessages(changed('catalog', { default: 'true' })), ["input 'catalog' default must be false"]);
});

test('Workflow tags - Too many inputs', () => {
  const extra = Array.from({ length: 22 }, (_, n): WorkflowInput => ({ ...OTHER, id: `other${n}` }));
  const counted = workflowMessages([...ALL, OTHER, ...extra]).filter((m) => m.includes('GitHub allows'));
  assert.deepEqual(counted, ['27 inputs: GitHub allows at most 25 workflow_dispatch inputs']);
});
