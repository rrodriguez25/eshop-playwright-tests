import { expect, test } from '../../fixtures/test';

// Proves the `testOrders` fixture and the user-bound `orderingApi` fixture, not eShop's ordering rows:
// those are claimed by the ordering specs.
test.describe('Test orders', () => {
  test.describe('for the logged-in new user', () => {
    test.use({ user: 'new' });

    test('Test orders - Placed order is listed for its buyer with its total', async ({ testOrders, orderingApi }) => {
      const order = await testOrders.place();

      const listed = await orderingApi.getOrders();

      expect(listed.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(order.total, '1 × 12.50 + 2 × 7.25').toBe(27);
    });

    test("Test orders - Another buyer's order isn't listed for the logged-in user", async ({ testOrders, orderingApi, testUsers }) => {
      const buyer = await testUsers.create();

      const order = await testOrders.place({ buyer, lines: [{ price: 30, quantity: 3 }] });

      const buyersOrders = await orderingApi.as(buyer).getOrders();
      const loggedInUsersOrders = await orderingApi.getOrders();
      expect(buyersOrders.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(loggedInUsersOrders).toEqual([]);
    });

    test('Test orders - A line given an existing catalog item uses that item', async ({ testOrders, testCatalogItems }) => {
      const item = await testCatalogItems.create({ price: 4.5 });

      const order = await testOrders.place({ lines: [{ item, quantity: 4 }] });

      expect(order.lines).toEqual([{ item, quantity: 4 }]);
      expect(order.total, '4 × 4.50').toBe(18);
    });
  });

  test.describe('for a static user', () => {
    test.use({ user: 'alice' });

    test('Test orders - A static user is refused as a buyer', async ({ testOrders }) => {
      await expect(testOrders.place()).rejects.toThrow(/static user "alice"/);
    });
  });

  test.describe('with no one logged in', () => {
    test('Test orders - Calling the Ordering API with no one logged in names .as() and .anonymous()', async ({ orderingApi }) => {
      await expect(orderingApi.getOrders()).rejects.toThrow(/No one is logged in.*\.as\(user\) or \.anonymous\(\)/);
    });
  });
});
