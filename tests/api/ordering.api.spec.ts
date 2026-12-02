import { test, expect } from '../../fixtures/test';

test.describe('Ordering API', () => {
  test.describe('auth contract — all endpoints require Bearer token', () => {
    test('Ordering - GET /api/orders returns 401 without a token', async ({ orderingApi }) => {
      const status = await orderingApi.anonymous().getOrdersStatus();
      expect(status).toBe(401);
    });

    test('Ordering - GET /api/orders/cardtypes returns 401 without a token', async ({ orderingApi }) => {
      const status = await orderingApi.anonymous().getCardTypesStatus();
      expect(status).toBe(401);
    });
  });
});
