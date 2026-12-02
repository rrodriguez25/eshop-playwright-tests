import { claims, expect, test } from '../../fixtures/test';

test.describe('Orders page', () => {
  // A user of its own, so the order list starts empty.
  test.use({ user: 'new' });

  test('Ordering - Orders page says No orders yet for a user with none', claims('ORD-READ-ORDERS-EMPTY', 'ui'), async ({ ordersPage }) => {
    await ordersPage.goto();
    await ordersPage.verifyPageIsOpen();

    await expect(ordersPage.noOrdersHeading).toBeVisible();
  });

  test("Ordering - Empty orders page's Start shopping opens the catalog", claims('ORD-ROUTE-ORDERS-START-SHOPPING', 'ui'), async ({ ordersPage, homePage }) => {
    await ordersPage.goto();
    await ordersPage.verifyPageIsOpen();

    await ordersPage.startShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });
});

test.describe('User menu', () => {
  // Opening the orders page only reads, so a static user will do.
  test.use({ user: 'alice' });

  test("Ordering - User menu's My orders opens the orders page", claims('ORD-ROUTE-MY-ORDERS', 'ui'), async ({ homePage, ordersPage }) => {
    await homePage.goto();
    await homePage.verifyPageIsOpen();
    await homePage.header.accountButton.hover();

    await homePage.header.myOrdersLink.click();

    await ordersPage.verifyPageIsOpen();
  });
});

test.describe('Ordering pages, logged out', () => {
  test('Ordering - Checkout page sends a logged-out visitor to the login page', claims('ORD-AUTHZ-CHECKOUT-LOGIN', 'ui'), async ({ checkoutPage, loginPage }) => {
    await checkoutPage.goto();

    await loginPage.verifyPageIsOpen();
  });

  test('Ordering - Orders page sends a logged-out visitor to the login page', claims('ORD-AUTHZ-ORDERS-LOGIN', 'ui'), async ({ ordersPage, loginPage }) => {
    await ordersPage.goto();

    await loginPage.verifyPageIsOpen();
  });
});
