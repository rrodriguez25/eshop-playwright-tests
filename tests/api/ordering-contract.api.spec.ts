import { expect, knownBug, test } from '../../fixtures/test';

/** An order number no order has: eShop's ids are ints counting up from 1. */
const NO_SUCH_ORDER = 2_147_483_647;

// OrderingApiService validates every response against eShop's OpenAPI document. Its cancel and ship
// `…Status` methods accept one undocumented status of a known bug, so the behaviour tests can run;
// these tests keep the contract check on it.
test.describe('Ordering API contract', { tag: ['@ordering', '@api-contract'] }, () => {
  // Refusing an unknown order changes nothing, so a static user will do.
  test.use({ user: 'alice' });

  test('Ordering - Refused PUT /api/orders/cancel returns a documented status', async ({ orderingApi }) => {
    // The Ordering API refuses a cancel or ship with an undocumented 500
    await knownBug('issue-2026-12-02-49503', async () => {
      expect(await orderingApi.cancelOrderCheckedStatus(NO_SUCH_ORDER)).toBeGreaterThanOrEqual(400);
    });
  });

  test('Ordering - Refused PUT /api/orders/ship returns a documented status', async ({ orderingApi }) => {
    // The Ordering API refuses a cancel or ship with an undocumented 500
    await knownBug('issue-2026-12-02-49503', async () => {
      expect(await orderingApi.shipOrderCheckedStatus(NO_SUCH_ORDER)).toBeGreaterThanOrEqual(400);
    });
  });
});
