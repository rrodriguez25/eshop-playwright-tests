import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSeededFaults, parseSeededFaults } from './key';

const BUG = {
  id: 'seeded-line-total',
  kind: 'eshop-bug',
  description: 'The cart line total ignores quantity',
  cause: { commit: 'seed: cart line total ignores quantity', file: 'src/WebApp/Components/Pages/Cart/CartPage.razor' },
  tests: ['Basket - Line total is unit price times quantity'],
};
const ENVIRONMENT = {
  id: 'seeded-order-processor-down',
  kind: 'environment',
  description: 'OrderProcessor is stopped',
  cause: { step: 'Stop OrderProcessor (seeded faults)' },
  tests: ['Ordering - Order for items in stock becomes Paid by itself'],
};

test('Seeded faults - parseSeededFaults reads a valid key', () => {
  const faults = parseSeededFaults([BUG, ENVIRONMENT]);

  assert.equal(faults.length, 2);
  assert.equal(faults[0]?.kind, 'eshop-bug');
  assert.deepEqual(faults[1]?.cause, { step: 'Stop OrderProcessor (seeded faults)' });
});

test('Seeded faults - parseSeededFaults rejects an unknown kind', () => {
  assert.throws(() => parseSeededFaults([{ ...BUG, kind: 'flaky' }]),
    { message: 'seeded-faults.json: "seeded-line-total".kind must be "eshop-bug", "test-issue" or "environment"' });
});

test('Seeded faults - parseSeededFaults rejects a fault that names no test', () => {
  assert.throws(() => parseSeededFaults([{ ...BUG, tests: [] }]),
    { message: 'seeded-faults.json: "seeded-line-total".tests must list at least one test title' });
});

test('Seeded faults - parseSeededFaults rejects an eShop change without its commit and file', () => {
  assert.throws(() => parseSeededFaults([{ ...BUG, kind: 'test-issue', cause: { file: 'x' } }]),
    { message: 'seeded-faults.json: "seeded-line-total".cause needs commit and file for a fault made in eShop' });
});

test('Seeded faults - parseSeededFaults rejects an environment fault without its workflow step', () => {
  assert.throws(() => parseSeededFaults([{ ...ENVIRONMENT, cause: {} }]),
    { message: 'seeded-faults.json: "seeded-order-processor-down".cause needs the workflow step that makes it' });
});

test('Seeded faults - parseSeededFaults rejects a repeated id', () => {
  assert.throws(() => parseSeededFaults([BUG, BUG]), { message: 'seeded-faults.json: "seeded-line-total" is listed twice' });
});

test('Seeded faults - checkSeededFaults accepts a title one test has', () => {
  const problems = checkSeededFaults(parseSeededFaults([BUG]), ['Basket › Basket - Line total is unit price times quantity']);

  assert.deepEqual(problems, []);
});

test('Seeded faults - checkSeededFaults reports a title no test has', () => {
  const problems = checkSeededFaults(parseSeededFaults([BUG]), ['Basket › Basket - Something else']);

  assert.deepEqual(problems, [{ level: 'error', where: 'seeded-line-total', message: '"Basket - Line total is unit price times quantity" is not a test in the suite' }]);
});

test('Seeded faults - checkSeededFaults reports a title two tests share', () => {
  const title = 'Basket - Line total is unit price times quantity';
  const problems = checkSeededFaults(parseSeededFaults([BUG]), [`Basket › ${title}`, `Basket logged in › ${title}`]);

  assert.deepEqual(problems, [{ level: 'error', where: 'seeded-line-total', message: `"${title}" names 2 tests` }]);
});
