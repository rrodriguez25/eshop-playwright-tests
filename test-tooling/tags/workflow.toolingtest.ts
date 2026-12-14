import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDispatchInputs } from './workflow';

const WORKFLOW = `name: Scoped tests

on:
  workflow_dispatch:
    # One checkbox per registered tag.
    inputs:
      # The fast checks that prove the system is up.
      smoke:
        description: '@smoke'
        type: boolean
        default: true
      contract:
        description: "@contract"
        type: boolean
        default: false
      other:
        description: Optional. Another tag or a title pattern for --grep, such as a catalog row id
        type: string
        default: ''
  pull_request:
    paths:
      - tests/**

jobs:
  plan:
    runs-on: ubuntu-24.04
`;

test('Workflow inputs - Reads id, description, type, default and the comment above', () => {
  const { inputs, problems } = readDispatchInputs(WORKFLOW);

  assert.deepEqual(problems, []);
  assert.deepEqual(inputs[0], {
    id: 'smoke', description: '@smoke', type: 'boolean', default: 'true',
    comment: 'The fast checks that prove the system is up.', line: 8,
  });
});

test('Workflow inputs - Quoted values are unquoted, and no comment reads as null', () => {
  const { inputs } = readDispatchInputs(WORKFLOW);

  assert.deepEqual(inputs.map((i) => [i.id, i.description, i.default, i.comment]), [
    ['smoke', '@smoke', 'true', 'The fast checks that prove the system is up.'],
    ['contract', '@contract', 'false', null],
    ['other', 'Optional. Another tag or a title pattern for --grep, such as a catalog row id', '', null],
  ]);
});

test("Workflow inputs - Single quotes inside a quoted value are unescaped", () => {
  const { inputs } = readDispatchInputs(`on:
  workflow_dispatch:
    inputs:
      x:
        description: 'it''s'
        type: boolean
        default: false
`);

  assert.equal(inputs[0]?.description, "it's");
});

test('Workflow inputs - Stops at the next trigger', () => {
  const { inputs } = readDispatchInputs(WORKFLOW);

  assert.deepEqual(inputs.map((i) => i.id), ['smoke', 'contract', 'other']);
});

test('Workflow inputs - Missing inputs block is a problem', () => {
  const { inputs, problems } = readDispatchInputs('on:\n  pull_request:\n    paths: [tests/**]\n');

  assert.deepEqual(inputs, []);
  assert.deepEqual(problems.map((p) => p.message), ['no workflow_dispatch inputs found']);
});
