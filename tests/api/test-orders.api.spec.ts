import { expect, test } from '../../fixtures/test';

// Proves the `orders` fixture and the user-bound `ordering` fixture, not eShop's ordering rows:
// those are claimed by the ordering specs.
test.describe('Test orders', () => {
  test.describe('for the logged-in new user', () => {
    test.use({ user: 'new' });

    test('are placed through the Ordering API and listed for their buyer', async ({ orders, ordering }) => {
      const order = await orders.place();

      const listed = await ordering.getOrders();

      expect(listed.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(order.total, '1 × 12.50 + 2 × 7.25').toBe(27);
    });

    test("for another buyer don't show in the logged-in user's orders", async ({ orders, ordering, users }) => {
      const buyer = await users.create();

      const order = await orders.place({ buyer, lines: [{ price: 30, quantity: 3 }] });

      const buyersOrders = await ordering.as(buyer).getOrders();
      const loggedInUsersOrders = await ordering.getOrders();
      expect(buyersOrders.map(summary => summary.orderNumber)).toEqual([order.orderNumber]);
      expect(loggedInUsersOrders).toEqual([]);
    });

    test('use an existing catalog item for a line given one', async ({ orders, catalogItems }) => {
      const item = await catalogItems.create({ price: 4.5 });

      const order = await orders.place({ lines: [{ item, quantity: 4 }] });

      expect(order.lines).toEqual([{ item, quantity: 4 }]);
      expect(order.total, '4 × 4.50').toBe(18);
    });
  });

  test.describe('for a static user', () => {
    test.use({ user: 'alice' });

    test('are refused, so a shared user never gets orders', async ({ orders }) => {
      await expect(orders.place()).rejects.toThrow(/static user "alice"/);
    });
  });

  test.describe('with no one logged in', () => {
    test('the Ordering API refuses to be called as nobody, naming the ways out', async ({ ordering }) => {
      await expect(ordering.getOrders()).rejects.toThrow(/No one is logged in.*\.as\(user\) or \.anonymous\(\)/);
    });
  });
});
