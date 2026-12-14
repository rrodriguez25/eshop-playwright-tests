import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claims } from './claims';

test('Claims - claims() adds a tag and an annotation per id', () => {
  assert.deepEqual(claims(['CAT-READ-A', 'CAT-READ-B'], 'api'), {
    tag: ['@CAT-READ-A', '@CAT-READ-B'],
    annotation: [
      { type: 'scenario', description: 'CAT-READ-A api' },
      { type: 'scenario', description: 'CAT-READ-B api' },
    ],
  });
});

test('Claims - claims() keeps an existing annotation', () => {
  const details = claims('CAT-READ-A', 'ui', { annotation: { type: 'issue', description: 'x' } });

  assert.deepEqual(details, {
    tag: ['@CAT-READ-A'],
    annotation: [{ type: 'issue', description: 'x' }, { type: 'scenario', description: 'CAT-READ-A ui' }],
  });
});

test('Claims - Row tags are the only tags', () => {
  // Tags go on the test.describe (conventions §9): claims() takes none.
  // @ts-expect-error tag is not a claims() detail
  const details = claims(['CAT-READ-A', 'CAT-READ-B'], 'api', { tag: '@smoke' });

  assert.deepEqual(details.tag, ['@CAT-READ-A', '@CAT-READ-B']);
});

test('Claims - claims() accepts a single id string', () => {
  assert.deepEqual(claims('CAT-READ-A', 'ui').tag, ['@CAT-READ-A']);
});

test('Claims - claims() does not duplicate a repeated id', () => {
  assert.deepEqual(claims(['CAT-READ-A', 'CAT-READ-A'], 'api').tag, ['@CAT-READ-A']);
});
