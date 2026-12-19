import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testArea } from './area';

const AREAS = new Set(['@catalog', '@ordering', '@basket', '@suite']);
const BY_PREFIX = new Map([['CAT', 'catalog'], ['ORD', 'ordering'], ['BSK', 'basket']]);

test("Test area - Claimed row's module wins over the first tag", () => {
  assert.equal(testArea(['@catalog', '@ordering'], ['ORD-FX-STOCK-LAST-UNIT'], AREAS, BY_PREFIX), 'ordering');
});

test('Test area - First claimed row decides when rows span modules', () => {
  assert.equal(testArea(['@basket', '@catalog'], ['BSK-ADD', 'CAT-READ-LIST'], AREAS, BY_PREFIX), 'basket');
});

test('Test area - Unknown prefix falls back to the first area tag', () => {
  assert.equal(testArea(['@smoke', '@catalog'], ['ORX-TYPO'], AREAS, BY_PREFIX), 'catalog');
});

test('Test area - No claims and no area tag is null', () => {
  assert.equal(testArea(['@smoke'], [], AREAS, BY_PREFIX), null);
});
