import { expect, test } from '../../fixtures/test';

// Proves the `orders` fixture and the user-bound `ordering` fixture, not eShop's ordering rows:
// those are claimed by the ordering specs.
test.describe('Test orders', () => {
  test.describe('for the logged-in new user', () => {
    test.use({ user: 'new' });

    test('are placed through the Ordering API and listed for their buyer', async ({ testOrders, orderingApi }) => {
      const order = await testOrders.place();

      const listed = await orderingApi.getOrders();

      expect(listed.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(order.total, '1 × 12.50 + 2 × 7.25').toBe(27);
    });

    test("for another buyer don't show in the logged-in user's orders", async ({ testOrders, orderingApi, testUsers }) => {
      const buyer = await testUsers.create();

      const order = await testOrders.place({ buyer, lines: [{ price: 30, quantity: 3 }] });

      const buyersOrders = await orderingApi.as(buyer).getOrders();
      const loggedInUsersOrders = await orderingApi.getOrders();
      expect(buyersOrders.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(loggedInUsersOrders).toEqual([]);
    });

    test('use an existing catalog item for a line given one', async ({ testOrders, testCatalogItems }) => {
      const item = await testCatalogItems.create({ price: 4.5 });

      const order = await testOrders.place({ lines: [{ item, quantity: 4 }] });

      expect(order.lines).toEqual([{ item, quantity: 4 }]);
      expect(order.total, '4 × 4.50').toBe(18);
    });
  });

  test.describe('for a static user', () => {
    test.use({ user: 'alice' });

    test('are refused, so a shared user never gets orders', async ({ testOrders }) => {
      await expect(testOrders.place()).rejects.toThrow(/static user "alice"/);
    });
  });

  test.describe('with no one logged in', () => {
    test('the Ordering API refuses to be called as nobody, naming the ways out', async ({ orderingApi }) => {
      await expect(orderingApi.getOrders()).rejects.toThrow(/No one is logged in.*\.as\(user\) or \.anonymous\(\)/);
    });
  });
});
