import { claims, expect, test } from '../../fixtures/test';
import { onlyOrderNumber } from '../../helpers/api/ordering';
import type { Address } from '../../helpers/setup/test-users';
import { addItemToBag } from '../../helpers/ui/basket';
import { ADDRESS_FIELDS, CheckoutPage, type AddressField, type ShippingAddress } from '../../pages/checkout-page';

/** The profile field each checkout field starts filled from. */
const PROFILE_FIELD: Record<AddressField, keyof Address> = { address: 'street', city: 'city', state: 'state', zipCode: 'zipCode', country: 'country' };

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

test.describe('Checkout form', () => {
  // A user of its own, so the bag holds only what the test adds.
  test.use({ user: 'new' });

  for (const field of ADDRESS_FIELDS) {
    const label = CheckoutPage.TEXTS.labels[field];
    test(`Ordering - Checkout with ${label} blank shows its required message`, claims('ORD-VAL-CHECKOUT-REQUIRED', 'ui'), async ({ itemPage, checkoutPage, testData }) => {
      const item = await testData.catalogItems.create();
      await addItemToBag(itemPage, item);
      await checkoutPage.goto();
      await checkoutPage.verifyPageIsOpen();
      await checkoutPage.input(field).clear();

      await checkoutPage.placeOrderButton.click();

      await expect(checkoutPage.fieldMessage(field)).toHaveText(CheckoutPage.TEXTS.required[field]);
      await checkoutPage.verifyPageIsOpen();
    });
  }

  test('Ordering - Checkout counts a City of only spaces as blank', claims('ORD-VAL-CHECKOUT-WHITESPACE', 'ui'), async ({ itemPage, checkoutPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();
    await checkoutPage.input('city').fill('   ');

    await checkoutPage.placeOrderButton.click();

    await expect(checkoutPage.fieldMessage('city')).toHaveText(CheckoutPage.TEXTS.required.city);
    await checkoutPage.verifyPageIsOpen();
  });

  test('Ordering - Checkout with an empty bag says the cart is empty and places no order', claims('ORD-VAL-CHECKOUT-EMPTY-BAG', 'ui'), async ({ checkoutPage, orderingApi }) => {
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    await checkoutPage.placeOrderButton.click();

    await expect(checkoutPage.cartEmptyMessage).toBeVisible();
    await checkoutPage.verifyPageIsOpen();
    expect(await orderingApi.getOrders(), 'no order should be created').toEqual([]);
  });

  test("Ordering - Checkout's Back to the shopping bag opens the cart", claims('ORD-ROUTE-CHECKOUT-BACK', 'ui'), async ({ checkoutPage, cartPage }) => {
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    await checkoutPage.backToBagLink.click();

    await cartPage.verifyPageIsOpen();
  });
});

test.describe('Placing an order', () => {
  // A user of its own, so the order placed is the user's only one.
  test.use({ user: 'new' });

  test('Ordering - Placing an order opens the orders page, which lists it', claims('ORD-WRITE-PLACE-ORDER', 'ui'), async ({ itemPage, checkoutPage, orderingApi, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    const ordersPage = await checkoutPage.placeOrder();

    await expect(ordersPage.order(await onlyOrderNumber(orderingApi))).toBeVisible();
  });

  test("Ordering - New order's total is the bag's total at checkout", claims('ORD-WRITE-PLACE-ORDER-TOTAL', 'ui'), async ({ itemPage, checkoutPage, orderingApi, testData }) => {
    const first = await testData.catalogItems.create({ price: 12.5 });
    const second = await testData.catalogItems.create({ price: 7.25 });
    await addItemToBag(itemPage, first, 1);
    await addItemToBag(itemPage, second, 2);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    const ordersPage = await checkoutPage.placeOrder();

    await expect(ordersPage.orderTotal(await onlyOrderNumber(orderingApi)), '1 × 12.50 + 2 × 7.25').toHaveText('$27.00');
  });

  test('Ordering - New order starts as Submitted', claims('ORD-WRITE-PLACE-ORDER-SUBMITTED', 'ui'), async ({ itemPage, checkoutPage, orderingApi, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    const ordersPage = await checkoutPage.placeOrder();

    // Read within eShop's one-minute grace period, before the order moves on by itself.
    await expect(ordersPage.orderStatus(await onlyOrderNumber(orderingApi))).toHaveText('Submitted');
  });

  test('Ordering - Order ships to the address entered at checkout, not the profile one', claims('ORD-WRITE-SHIPPING-ADDRESS', 'ui'), async ({ itemPage, checkoutPage, orderingApi, testData }) => {
    // Differs in every field from the profile address the form starts with.
    const entered: ShippingAddress = { address: '500 Oracle Pkwy', city: 'Redwood City', state: 'CA', zipCode: '94065', country: 'United States' };
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();
    await checkoutPage.fillShippingAddress(entered);

    await checkoutPage.placeOrder();

    // The web app shows no address after placing; the Ordering API's order details are the one place.
    const order = await orderingApi.getOrder(await onlyOrderNumber(orderingApi));
    expect({ street: order.street, city: order.city, state: order.state, zipCode: order.zipcode, country: order.country })
      .toEqual({ street: entered.address, city: entered.city, state: entered.state, zipCode: entered.zipCode, country: entered.country });
  });
});

test.describe('Checkout form, prefilled', () => {
  // Every test user gets the same default address, so this user gets one of its own: a value the
  // form could only have taken from this user's profile.
  const PROFILE: Address = { street: '742 Evergreen Terrace', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' };

  for (const field of ADDRESS_FIELDS) {
    const label = CheckoutPage.TEXTS.labels[field];
    test(`Ordering - Checkout ${label} starts filled from the user's profile`, claims('ORD-UI-CHECKOUT-PREFILLED', 'ui'), async ({ checkoutPage, testData, logInAs }) => {
      const shopper = await testData.users.create(PROFILE);
      await logInAs(shopper);

      await checkoutPage.goto();

      await checkoutPage.verifyPageIsOpen();
      await expect(checkoutPage.input(field)).toHaveValue(shopper[PROFILE_FIELD[field]]);
    });
  }
});
