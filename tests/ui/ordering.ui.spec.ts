import { claims, expect, knownBug, test } from '../../fixtures/test';
import { onlyOrderNumber } from '../../helpers/api/ordering';
import { expectToStay } from '../../helpers/retry-helper';
import type { Address } from '../../helpers/setup/test-users';
import { addItemToBag } from '../../helpers/ui/basket';
import { ADDRESS_FIELDS, CheckoutPage, type AddressField, type ShippingAddress } from '../../pages/checkout-page';
import { OrdersPage } from '../../pages/orders-page';

/** The profile field each checkout field starts filled from. */
const PROFILE_FIELD: Record<AddressField, keyof Address> = { address: 'street', city: 'city', state: 'state', zipCode: 'zipCode', country: 'country' };
const STATUS = OrdersPage.TEXTS.status;

/** The first three numbers in a date's text, sorted: the same for a date in any culture's format. */
function dateNumbers(text: string): number[] {
  return (text.match(/\d+/g) ?? []).slice(0, 3).map(Number).sort((a, b) => a - b);
}

test.describe('Orders page', { tag: '@ordering' }, () => {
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

test.describe('User menu', { tag: '@ordering' }, () => {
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

test.describe('Ordering pages, logged out', { tag: '@ordering' }, () => {
  test('Ordering - Checkout page sends a logged-out visitor to the login page', claims('ORD-AUTHZ-CHECKOUT-LOGIN', 'ui'), async ({ checkoutPage, loginPage }) => {
    await checkoutPage.goto();

    await loginPage.verifyPageIsOpen();
  });

  test('Ordering - Orders page sends a logged-out visitor to the login page', claims('ORD-AUTHZ-ORDERS-LOGIN', 'ui'), async ({ ordersPage, loginPage }) => {
    await ordersPage.goto();

    await loginPage.verifyPageIsOpen();
  });
});

test.describe('Checkout form', { tag: '@ordering' }, () => {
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

test.describe('Placing an order', { tag: '@ordering' }, () => {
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
    await expect(ordersPage.orderStatus(await onlyOrderNumber(orderingApi))).toHaveText(STATUS.submitted);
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

  test('Ordering - Clicking Place order twice creates one order', claims('ORD-WRITE-PLACE-ORDER-ONCE', 'ui'), async ({ itemPage, checkoutPage, ordersPage, orderingApi, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    await checkoutPage.placeOrderButton.dblclick();

    await ordersPage.verifyPageIsOpen();
    // Precondition: the order was placed, so a count of 0 can't pass for the bug below.
    await expect.poll(async () => (await orderingApi.getOrders()).length, { message: 'an order should be placed' }).toBeGreaterThan(0);
    // Double-clicking Place order creates two orders
    await knownBug('issue-2026-12-01-55068', async () => {
      // When it does, the second order appears about 2 s after the orders page opens; 5 s covers it.
      await expectToStay(async () => (await orderingApi.getOrders()).length, 1, { forMs: 5_000, message: "the user's number of orders" });
    });
  });
});

test.describe('Orders page with orders', { tag: '@ordering' }, () => {
  // A user of its own, so the orders seeded are the user's only ones.
  test.use({ user: 'new' });

  test("Ordering - Orders page lists an order's number", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
    const placed = await testData.orders.place();

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    await expect(ordersPage.order(placed.orderNumber)).toBeVisible();
  });

  test("Ordering - Orders page shows an order's date", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
    const placed = await testData.orders.place();
    const { date } = await orderingApi.getOrder(placed.orderNumber);
    if (!date) throw new Error(`order ${placed.orderNumber} has no date`);

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    // The server prints the date in its own culture (eShop sets none), so the order and padding of
    // year, month and day vary: compare the cell's first three numbers with the API's date.
    await expect.poll(async () => dateNumbers(await ordersPage.orderDate(placed.orderNumber).innerText()))
      .toEqual(dateNumbers(date.slice(0, 10)));
  });

  test("Ordering - Orders page shows an order's status", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
    const placed = await testData.orders.place();

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    // Read within eShop's one-minute grace period, before the order moves on by itself.
    await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  });

  test("Ordering - Orders page shows an order's total", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
    const placed = await testData.orders.place({ lines: [{ price: 12.5, quantity: 1 }, { price: 7.25, quantity: 2 }] });

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    await expect(ordersPage.orderTotal(placed.orderNumber), '1 × 12.50 + 2 × 7.25').toHaveText('$27.00');
  });

  test("Ordering - Order's total is units times unit price over its lines, shown with two decimals", claims('ORD-READ-ORDERS-TOTAL', 'ui'), async ({ ordersPage, testData }) => {
    // 3 × 4.10 + 2 × 2.50 = 17.30: no line alone makes it, and its second decimal is a zero the
    // format must keep.
    const placed = await testData.orders.place({ lines: [{ price: 4.1, quantity: 3 }, { price: 2.5, quantity: 2 }] });

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    await expect(ordersPage.orderTotal(placed.orderNumber)).toHaveText('$17.30');
  });

  test("Ordering - Orders page leaves out another user's orders", claims('ORD-READ-ORDERS-OWN', 'ui'), async ({ ordersPage, testData }) => {
    const own = await testData.orders.place();
    const otherBuyer = await testData.users.create();
    const others = await testData.orders.place({ buyer: otherBuyer });

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    await expect(ordersPage.order(own.orderNumber)).toBeVisible();
    await expect(ordersPage.order(others.orderNumber)).toHaveCount(0);
  });

  test('Ordering - Order cancelled through the API shows Cancelled', claims('ORD-WRITE-CANCEL-SHOWN', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
    const placed = await testData.orders.place();
    // The web app has no cancel button: cancelling is API only.
    await orderingApi.cancelOrder(placed.orderNumber);

    await ordersPage.goto();

    await ordersPage.verifyPageIsOpen();
    await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled);
  });
});

test.describe('Order status over time', { tag: '@ordering' }, () => {
  // A user of its own, so the orders seeded are the user's only ones.
  test.use({ user: 'new' });
  // eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  // then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event
  // queue (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by
  // every order in the pipeline. Five describes let orders run: this one and "Order status over
  // time, critical" (6 steps together), "Buying, critical" (2 steps), and "orders eShop moves on"
  // (9 steps) and "the last unit" (4 steps) in `tests/api/ordering.api.spec.ts`, which `pnpm test`
  // runs at the same time. All run three times at once (`--repeat-each=3`): 63 steps, so the last
  // can wait 90 s + 63 × 10 s = 720 s. Other tests' orders stay out of the queue: they are
  // cancelled while still submitted, when their user is cleaned up.
  test.describe.configure({ timeout: 840_000 });
  const STATUS_CHANGE_TIMEOUT = 750_000;

  test('Ordering - Order for items in stock becomes Paid by itself', claims('ORD-FX-STATUS-TO-PAID', 'ui'), async ({ ordersPage, testData }) => {
    const placed = await testData.orders.place();

    // Reloaded each time, so the test doesn't depend on the page refreshing itself.
    await expect(async () => {
      await ordersPage.goto();
      await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
    }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  });

  test("Ordering - Open orders page shows an order's new status without a reload", claims('ORD-FX-ORDERS-PAGE-REFRESH', 'ui'), async ({ ordersPage, testData }) => {
    const placed = await testData.orders.place();
    await ordersPage.goto();
    await ordersPage.verifyPageIsOpen();
    // Precondition: the page was loaded before the status changed.
    await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);

    // The first status after Submitted: set once the grace period ends, ahead of the slow steps.
    await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.awaitingValidation, { timeout: STATUS_CHANGE_TIMEOUT });
  });

  test('Ordering - Open orders page shows Cancelled without a reload when stock is short', claims('ORD-FX-STOCK-REJECTED-REFRESH', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
    const item = await testData.catalogItems.create({ availableStock: 1 });
    const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
    await ordersPage.goto();
    await ordersPage.verifyPageIsOpen();
    // Precondition: the page was loaded before the status changed.
    await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);

    // Wait for eShop to cancel the order, read through the API, so the page has only the push left.
    await expect.poll(async () => (await orderingApi.getOrder(placed.orderNumber)).status, { timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
      .toBe(STATUS.cancelled);
    // Open orders page doesn't show Cancelled when stock is short
    await knownBug('issue-2026-12-02-11995', async () => {
      // The web app pushes a status change to an open page as it happens; 10 s leaves room for it.
      await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 10_000 });
    });
  });
});

test.describe('Order status over time, critical', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  test.use({ user: 'new' });
  // Same pipeline and budget as "Order status over time" above.
  test.describe.configure({ timeout: 840_000 });
  const STATUS_CHANGE_TIMEOUT = 750_000;

  test('Ordering - Order for more units than in stock is cancelled', claims('ORD-FX-STOCK-REJECTED', 'ui'), async ({ ordersPage, testData }) => {
    const item = await testData.catalogItems.create({ availableStock: 1 });
    const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });

    // Reloaded each time, so the test doesn't depend on the page refreshing itself.
    await expect(async () => {
      await ordersPage.goto();
      await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 1_000 });
    }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  });
});

test.describe('Checkout form, prefilled', { tag: '@ordering' }, () => {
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

test.describe('Buying, critical', { tag: ['@ordering', '@basket', '@catalog', '@critical'] }, () => {
  // A user of its own, so the order placed is the user's only one.
  test.use({ user: 'new' });
  // Same pipeline and budget as "Order status over time" above; this test's one order takes 2 steps.
  test.describe.configure({ timeout: 840_000 });
  const STATUS_CHANGE_TIMEOUT = 750_000;

  test('Ordering - A customer buys two products: the order is Paid and the stock drops', claims('ORD-FX-BUY-PICKED-PAID', 'ui'), async ({ itemPage, cartPage, checkoutPage, catalogApi, orderingApi, testData }) => {
    const first = await testData.catalogItems.create({ availableStock: 10 });
    const second = await testData.catalogItems.create({ availableStock: 10 });

    await addItemToBag(itemPage, first, 1);
    await addItemToBag(itemPage, second, 2);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();
    await cartPage.checkOutLink.click();
    await checkoutPage.verifyPageIsOpen();
    const ordersPage = await checkoutPage.placeOrder();
    const orderNumber = await onlyOrderNumber(orderingApi);

    const lines = (await orderingApi.getOrder(orderNumber)).orderItems ?? [];
    expect(lines.map((line) => [line.productName, Number(line.units)]).sort(), 'one order with the two products bought')
      .toEqual([[first.name, 1], [second.name, 2]].sort());
    // Reloaded each time, so the test doesn't depend on the page refreshing itself.
    await expect(async () => {
      await ordersPage.goto();
      await expect(ordersPage.orderStatus(orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
    }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
    // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
    await expect.poll(async () => [(await catalogApi.getItem(first.id)).availableStock, (await catalogApi.getItem(second.id)).availableStock], {
      message: '10 in stock each, 1 and 2 bought', timeout: 30_000,
    }).toEqual([9, 8]);
  });
});
