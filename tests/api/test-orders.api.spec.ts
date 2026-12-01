import { expect, test } from '../../fixtures/test';

// Proves the `orders` and `accessTokens` fixtures, not eShop's ordering rows: those are claimed by
// the ordering specs.
test.describe('Test orders', () => {
  test.describe('for the logged-in new user', () => {
    test.use({ user: 'new' });

    test('are placed through the Ordering API and listed for their buyer', async ({ orders, ordering, accessTokens }) => {
      const order = await orders.place();

      const listed = await ordering.getOrders(await accessTokens.ordering());

      expect(listed.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(order.total, '1 × 12.50 + 2 × 7.25').toBe(27);
    });

    test("for another buyer don't show in the logged-in user's orders", async ({ orders, ordering, accessTokens, users }) => {
      const buyer = await users.create();

      const order = await orders.place({ buyer, lines: [{ price: 30, quantity: 3 }] });

      expect((await ordering.getOrders(await accessTokens.ordering(buyer))).map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(await ordering.getOrders(await accessTokens.ordering())).toEqual([]);
    });
  });

  test.describe('for a static user', () => {
    test.use({ user: 'alice' });

    test('are refused, so a shared user never gets orders', async ({ orders }) => {
      await expect(orders.place()).rejects.toThrow(/static user "alice"/);
    });
  });
});
