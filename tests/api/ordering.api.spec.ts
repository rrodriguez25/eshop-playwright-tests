import { randomUUID } from 'node:crypto';
import { claims, expect, knownBug, test } from '../../fixtures/test';
import { ORDER_STATUS, type CreateOrderRequest } from '../../api/ordering-api-service';
import { orderRequest, waitForOrderStatus } from '../../helpers/api/ordering';

/** What eShop reads an empty `x-requestid` as: the empty GUID (`Guid.Empty`). */
const EMPTY_REQUEST_ID = '00000000-0000-0000-0000-000000000000';
/** An order number no order has: eShop's ids are ints counting up from 1. */
const NO_SUCH_ORDER = 2_147_483_647;

/**
 * For tests that rely on `OrderingApiService` accepting a refusal's undocumented 500. Shown in the
 * report, so the tests to tighten are easy to find once the bug is fixed.
 */
const AWAITING_REFUSAL_FIX = {
  annotation: {
    type: 'pending-bug-fix',
    description: 'issue-2026-12-02-49503: once eShop refuses with a documented status, assert that status here ' +
      'and remove UNDOCUMENTED_REFUSAL_STATUS from api/ordering-api-service.ts',
  },
};

/**
 * A refusal while issue-2026-12-02-49503 is open: any error status but 401, which would mean the
 * token failed rather than the call being refused. Once the bug is fixed, the documented status.
 */
function expectRefused(status: number): void {
  expect(status, 'an error status').toBeGreaterThanOrEqual(400);
  expect(status, 'refused for the order, not for the token').not.toBe(401);
}

/** Two lines whose total (27.00) no single line can make. */
const TWO_LINES = [{ price: 12.5, quantity: 1 }, { price: 7.25, quantity: 2 }];

test.describe('Ordering API, no token', { tag: '@ordering' }, () => {
  // A body eShop never reads: the token is checked first.
  const anyOrder = orderRequest(
    { id: randomUUID(), username: 'no-one', street: '1 Main St', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' },
    [],
  );

  test('Ordering - GET /api/orders returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().getOrdersStatus()).toBe(401);
  });

  test('Ordering - GET /api/orders/{orderId} returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().getOrderStatus(1)).toBe(401);
  });

  test('Ordering - GET /api/orders/cardtypes returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().getCardTypesStatus()).toBe(401);
  });

  test('Ordering - POST /api/orders returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().createOrderStatus(anyOrder, randomUUID())).toBe(401);
  });

  test('Ordering - POST /api/orders/draft returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().createDraftStatus({ buyerId: anyOrder.buyer, items: [] })).toBe(401);
  });

  test('Ordering - PUT /api/orders/cancel returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().cancelOrderStatus(1)).toBe(401);
  });

  test('Ordering - PUT /api/orders/ship returns 401 without a token', claims('ORD-AUTHZ-API-TOKEN', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.anonymous().shipOrderStatus(1)).toBe(401);
  });
});

test.describe('Ordering API, reads', { tag: '@ordering' }, () => {
  // Reading card types and a missing order changes nothing, so a static user will do.
  test.use({ user: 'alice' });

  test('Ordering - GET /api/orders/cardtypes lists Amex, Visa and MasterCard', claims('ORD-READ-CARD-TYPES', 'api'), async ({ orderingApi }) => {
    const cardTypes = await orderingApi.getCardTypes();

    expect([...cardTypes].sort((a, b) => Number(a.id) - Number(b.id)))
      .toEqual([{ id: 1, name: 'Amex' }, { id: 2, name: 'Visa' }, { id: 3, name: 'MasterCard' }]);
  });

  test('Ordering - GET /api/orders/{orderId} returns 404 for an order that does not exist', claims('ORD-READ-DETAIL-NOT-FOUND', 'api'), async ({ orderingApi }) => {
    expect(await orderingApi.getOrderStatus(NO_SUCH_ORDER)).toBe(404);
  });

  test('Ordering - PUT /api/orders/cancel refuses an order that does not exist', claims('ORD-VAL-CANCEL-NOT-FOUND', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi }) => {
    const status = await orderingApi.cancelOrderStatus(NO_SUCH_ORDER);

    expectRefused(status);
  });

  test('Ordering - PUT /api/orders/ship refuses an order that does not exist', claims('ORD-VAL-SHIP-NOT-FOUND', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi }) => {
    const status = await orderingApi.shipOrderStatus(NO_SUCH_ORDER);

    expectRefused(status);
  });
});

test.describe('Ordering API, a buyer of its own', { tag: '@ordering' }, () => {
  test('Ordering - GET /api/orders is empty for a user with no orders', claims('ORD-READ-LIST-EMPTY', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();

    const orders = await orderingApi.as(buyer).getOrders();

    expect(orders).toEqual([]);
  });

  test('Ordering - POST /api/orders with an empty request id returns 400 and creates no order', claims('ORD-VAL-CREATE-EMPTY-REQUEST-ID', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const item = await testData.catalogItems.create();
    const asBuyer = orderingApi.as(buyer);

    const status = await asBuyer.createOrderStatus(orderRequest(buyer, [{ item, quantity: 1 }]), EMPTY_REQUEST_ID);

    expect(status).toBe(400);
    expect(await asBuyer.getOrders(), 'no order should be created').toEqual([]);
  });

  test('Ordering - PUT /api/orders/cancel with an empty request id returns 400 and leaves the order Submitted', claims('ORD-VAL-CANCEL-EMPTY-REQUEST-ID', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);

    const status = await asBuyer.cancelOrderStatus(placed.orderNumber, EMPTY_REQUEST_ID);

    expect(status).toBe(400);
    // Read within eShop's one-minute grace period, before the order moves on by itself.
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  });

  test('Ordering - PUT /api/orders/ship with an empty request id returns 400 and leaves the order Submitted', claims('ORD-VAL-SHIP-EMPTY-REQUEST-ID', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);

    const status = await asBuyer.shipOrderStatus(placed.orderNumber, EMPTY_REQUEST_ID);

    expect(status).toBe(400);
    // Read within eShop's one-minute grace period, before the order moves on by itself.
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  });
});

test.describe('Ordering API, one order', { tag: '@ordering' }, () => {
  // Every test reads its order within eShop's one-minute grace period, before it moves on by itself.

  test('Ordering - POST /api/orders creates an order that starts Submitted', claims('ORD-WRITE-PLACE-ORDER-SUBMITTED', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();

    const placed = await testData.orders.place({ buyer });

    expect((await orderingApi.as(buyer).getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  });

  test("Ordering - GET /api/orders lists each order's number, date, status and total", claims('ORD-READ-ORDERS-ROW', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placedAt = Date.now();
    const placed = await testData.orders.place({ buyer, lines: TWO_LINES });

    const orders = await orderingApi.as(buyer).getOrders();

    expect(orders).toEqual([{ orderNumber: placed.orderNumber, date: expect.any(String), status: ORDER_STATUS.submitted, total: 27 }]);
    // The server's clock is this machine's; a minute either way allows for the call itself.
    expect(Math.abs(Date.parse(orders[0]?.date ?? '') - placedAt), 'order date should be when it was placed').toBeLessThan(60_000);
  });

  test("Ordering - GET /api/orders lists only the caller's orders", claims('ORD-READ-ORDERS-OWN', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const other = await testData.users.create();
    const own = await testData.orders.place({ buyer });
    await testData.orders.place({ buyer: other });

    const orders = await orderingApi.as(buyer).getOrders();

    expect(orders.map(order => order.orderNumber)).toEqual([own.orderNumber]);
  });

  test("Ordering - GET /api/orders/{orderId} shows the order's status, address, lines and total", claims('ORD-READ-DETAIL', 'api'), async ({ orderingApi, testData }) => {
    // An address only this buyer has, so the order's can only have come from this request.
    const buyer = await testData.users.create({ street: '742 Evergreen Terrace', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' });
    const placed = await testData.orders.place({ buyer, lines: TWO_LINES });

    const order = await orderingApi.as(buyer).getOrder(placed.orderNumber);

    expect(order).toMatchObject({
      orderNumber: placed.orderNumber,
      status: ORDER_STATUS.submitted,
      street: buyer.street, city: buyer.city, state: buyer.state, zipcode: buyer.zipCode, country: buyer.country,
      total: 27,
    });
    expect(order.orderItems ?? []).toEqual(expect.arrayContaining(placed.lines.map(({ item, quantity }) =>
      expect.objectContaining({ productName: item.name, units: quantity, unitPrice: item.price }))));
    expect(order.orderItems).toHaveLength(placed.lines.length);
  });

  test('Ordering - POST /api/orders/draft prices one line per product and creates no order', claims('ORD-READ-DRAFT-TOTAL', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const first = await testData.catalogItems.create({ price: 12.5 });
    const second = await testData.catalogItems.create({ price: 7.25 });
    const { items } = orderRequest(buyer, [{ item: first, quantity: 1 }, { item: second, quantity: 2 }]);
    const asBuyer = orderingApi.as(buyer);

    const draft = await asBuyer.createDraft({ buyerId: buyer.id, items });

    expect(draft.total, '1 × 12.50 + 2 × 7.25').toBe(27);
    expect(draft.orderItems?.map(line => ({ productId: line.productId, units: line.units })))
      .toEqual(expect.arrayContaining([{ productId: first.id, units: 1 }, { productId: second.id, units: 2 }]));
    expect(draft.orderItems).toHaveLength(2);
    expect(await asBuyer.getOrders(), 'a draft should create no order').toEqual([]);
  });

  test('Ordering - POST /api/orders/draft merges a product posted twice into one line', claims('ORD-READ-DRAFT-SAME-PRODUCT', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const item = await testData.catalogItems.create({ price: 4.5 });
    const { items } = orderRequest(buyer, [{ item, quantity: 1 }, { item, quantity: 2 }]);

    const draft = await orderingApi.as(buyer).createDraft({ buyerId: buyer.id, items });

    expect(draft.orderItems?.map(line => ({ productId: line.productId, units: line.units }))).toEqual([{ productId: item.id, units: 3 }]);
  });

  test('Ordering - POST /api/orders merges a product posted twice into one line', claims('ORD-WRITE-CREATE-SAME-PRODUCT', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const item = await testData.catalogItems.create({ price: 4.5 });

    const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }, { item, quantity: 2 }] });

    const order = await orderingApi.as(buyer).getOrder(placed.orderNumber);
    expect(order.orderItems?.map(line => ({ productName: line.productName, units: line.units }))).toEqual([{ productName: item.name, units: 3 }]);
  });

  test('Ordering - POST /api/orders twice with one request id creates one order', claims('ORD-WRITE-CREATE-DUPLICATE-REQUEST', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const item = await testData.catalogItems.create();
    const order = orderRequest(buyer, [{ item, quantity: 1 }]);
    const requestId = randomUUID();
    const asBuyer = orderingApi.as(buyer);

    await asBuyer.createOrder(order, requestId);
    await asBuyer.createOrder(order, requestId);

    // The order is saved before the call returns, so the count is final.
    expect(await asBuyer.getOrders()).toHaveLength(1);
  });

  test('Ordering - PUT /api/orders/cancel cancels a Submitted order', claims('ORD-WRITE-CANCEL', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);

    await asBuyer.cancelOrder(placed.orderNumber);

    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  });

  test('Ordering - PUT /api/orders/cancel on a Cancelled order leaves it Cancelled', claims('ORD-WRITE-CANCEL-AGAIN', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);
    await asBuyer.cancelOrder(placed.orderNumber);

    // The row is about the order's status, whatever the second call answers.
    await asBuyer.cancelOrderStatus(placed.orderNumber);

    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  });

  test('Ordering - PUT /api/orders/ship refuses a Submitted order, which stays Submitted', claims('ORD-VAL-SHIP-NOT-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);

    const status = await asBuyer.shipOrderStatus(placed.orderNumber);

    expectRefused(status);
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  });

  test('Ordering - PUT /api/orders/ship refuses a Cancelled order, which stays Cancelled', claims('ORD-VAL-SHIP-CANCELLED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);
    await asBuyer.cancelOrder(placed.orderNumber);

    const status = await asBuyer.shipOrderStatus(placed.orderNumber);

    expectRefused(status);
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  });
});

test.describe("Ordering API, another buyer's order", { tag: '@ordering' }, () => {
  // Every test reads its order within eShop's one-minute grace period, before it moves on by itself.

  test("Ordering - GET /api/orders/{orderId} refuses another buyer's order", claims('ORD-AUTHZ-DETAIL-OWN', 'api'), async ({ orderingApi, testData }) => {
    const owner = await testData.users.create();
    const other = await testData.users.create();
    const placed = await testData.orders.place({ buyer: owner });

    const status = await orderingApi.as(other).getOrderStatus(placed.orderNumber);

    // GET /api/orders/{orderId} returns any user's order to any logged-in user
    await knownBug('issue-2026-12-03-23858', async () => {
      expect([403, 404], 'forbidden, or hidden as not found').toContain(status);
    });
  });

  test("Ordering - PUT /api/orders/cancel by another buyer leaves the order Submitted", claims('ORD-AUTHZ-CANCEL-OWN', 'api'), async ({ orderingApi, testData }) => {
    const owner = await testData.users.create();
    const other = await testData.users.create();
    const placed = await testData.orders.place({ buyer: owner });

    // The row is about the order's status, whatever the call answers.
    await orderingApi.as(other).cancelOrderStatus(placed.orderNumber);

    const { status } = await orderingApi.as(owner).getOrder(placed.orderNumber);
    // PUT /api/orders/cancel lets any logged-in user cancel another user's order
    await knownBug('issue-2026-12-03-24653', async () => {
      expect(status).toBe(ORDER_STATUS.submitted);
    });
  });

  test('Ordering - POST /api/orders naming another user places the order for the caller', claims('ORD-AUTHZ-CREATE-OWN', 'api'), async ({ orderingApi, testData }) => {
    const caller = await testData.users.create();
    const named = await testData.users.create();
    const item = await testData.catalogItems.create();

    await orderingApi.as(caller).createOrder(orderRequest(named, [{ item, quantity: 1 }]), randomUUID());

    const namedOrders = await orderingApi.as(named).getOrders();
    const callerOrders = await orderingApi.as(caller).getOrders();
    // POST /api/orders places the order for the user named in the body, not the caller
    await knownBug('issue-2026-12-03-32108', async () => {
      expect(namedOrders, 'no order for the user the body names').toEqual([]);
      expect(callerOrders, 'one order for the caller').toHaveLength(1);
    });
  });
});

test.describe('Ordering API, orders eShop moves on', { tag: '@ordering' }, () => {
  // eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  // then 10 s per stock and payment step on Ordering's one event queue, shared by every order in
  // the pipeline. Five describes let orders run: this one (9 steps: four paid at 2 each, one
  // rejected at 1), "the last unit" below (4 steps), and in `tests/ui/ordering.ui.spec.ts` "Order
  // status over time" with its critical sibling (6 steps) and "Buying, critical" (2 steps), which
  // `pnpm test` runs at the same time. All run three times at once (`--repeat-each=3`): 63 steps,
  // so the last can wait 90 s + 63 × 10 s = 720 s. Other tests' orders are cancelled while still
  // submitted, when their user is cleaned up.
  test.describe.configure({ timeout: 840_000 });
  const STATUS_CHANGE_TIMEOUT = 750_000;

  test('Ordering - PUT /api/orders/ship ships a Paid order', claims('ORD-WRITE-SHIP', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);
    await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);

    await asBuyer.shipOrder(placed.orderNumber);

    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  });

  test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);
    await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);

    const status = await asBuyer.cancelOrderStatus(placed.orderNumber);

    expectRefused(status);
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  });

  test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);
    await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
    await asBuyer.shipOrder(placed.orderNumber);

    const status = await asBuyer.cancelOrderStatus(placed.orderNumber);

    expectRefused(status);
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  });

  test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const item = await testData.catalogItems.create({ availableStock: 10 });
    const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });

    await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);

    // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
    await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
      .toBe(8);
  });

  // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
  test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
    annotation: {
      type: 'fixme',
      description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
        'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
    },
  }), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });

    // Payment comes after the stock check; a failed payment cancels the order
    // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
    await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  });

  test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const inStock = await testData.catalogItems.create({ availableStock: 10 });
    const short = await testData.catalogItems.create({ availableStock: 1 });
    const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
    const asBuyer = orderingApi.as(buyer);

    await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);

    const { description } = await asBuyer.getOrder(placed.orderNumber);
    expect(description).toContain(short.name);
    expect(description, 'only the product without stock').not.toContain(inStock.name);
  });
});

test.describe('Ordering API, the last unit', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  // Same pipeline and budget as "orders eShop moves on" above. This test's two orders take up to 4
  // steps: both confirmed and paid when eShop oversells, else one paid (2) and one rejected (1).
  test.describe.configure({ timeout: 840_000 });
  const STATUS_CHANGE_TIMEOUT = 750_000;
  const SETTLED = expect.stringMatching(new RegExp(`^(${ORDER_STATUS.paid}|${ORDER_STATUS.cancelled})$`));

  test('Ordering - Two orders for the last unit: one is paid, the other cancelled', claims('ORD-FX-STOCK-LAST-UNIT', 'api'), async ({ orderingApi, testData }) => {
    const buyers = [await testData.users.create(), await testData.users.create()];
    const item = await testData.catalogItems.create({ availableStock: 1 });
    // Placed back to back, so both reach stock validation in the same OrderProcessor pass.
    const placed = await Promise.all(buyers.map(async (buyer) => ({ asBuyer: orderingApi.as(buyer), order: await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }] }) })));
    const statuses = () => Promise.all(placed.map(async ({ asBuyer, order }) => (await asBuyer.getOrder(order.orderNumber)).status ?? 'none'));

    // Polls the statuses themselves, so a timeout shows where each order stopped.
    await expect.poll(statuses, { message: 'both orders paid or cancelled', timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
      .toEqual([SETTLED, SETTLED]);

    // Both orders are paid: Catalog checks the stock without reserving it.
    await knownBug('issue-2026-12-18-24858', async () => {
      expect((await statuses()).sort(), 'one unit in stock, two orders').toEqual([ORDER_STATUS.cancelled, ORDER_STATUS.paid]);
    });
  });
});

/** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };

/**
 * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
 * a loop of its own over its group.
 */
const INVALID: Record<'noItems' | 'address' | 'cardNumber' | 'expired' | 'securityNumber' | 'units', InvalidOrder[]> = {
  noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  address: [
    { what: 'an empty street', change: order => ({ ...order, street: '' }) },
    { what: 'an empty city', change: order => ({ ...order, city: '' }) },
    { what: 'an empty state', change: order => ({ ...order, state: '' }) },
    { what: 'an empty country', change: order => ({ ...order, country: '' }) },
    { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  ],
  cardNumber: [
    { what: 'an 11-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(11) }) },
    { what: 'a 20-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(20) }) },
  ],
  expired: [{ what: 'an expired card', change: order => ({ ...order, cardExpiration: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }) }],
  securityNumber: [
    { what: 'a 2-character security number', change: order => ({ ...order, cardSecurityNumber: '12' }) },
    { what: 'a 4-character security number', change: order => ({ ...order, cardSecurityNumber: '1234' }) },
  ],
  units: [
    { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
    { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  ],
};

/**
 * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
 * afterwards. The order is created, when it is, before the call returns.
 */
async function postInvalidOrder(
  { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  change: InvalidOrder['change'],
): Promise<{ status: number; orders: unknown[] }> {
  const buyer = await testData.users.create();
  const item = await testData.catalogItems.create();
  const asBuyer = orderingApi.as(buyer);
  const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  return { status, orders: await asBuyer.getOrders() };
}

test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  for (const { what, change } of INVALID.noItems) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }
  for (const { what, change } of INVALID.address) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }
  for (const { what, change } of INVALID.cardNumber) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }
  for (const { what, change } of INVALID.expired) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-EXPIRED', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }
  for (const { what, change } of INVALID.securityNumber) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-SECURITY-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }
  for (const { what, change } of INVALID.units) {
    test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
      const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);

      expect(orders, 'no order should be created').toEqual([]);
      // POST /api/orders answers 200 to an invalid order it refuses
      await knownBug('issue-2026-12-02-05007', async () => {
        expect(status).toBe(400);
      });
    });
  }

  // The other side of the card number's 12-to-19-digit boundary.
  for (const digits of [12, 19]) {
    test(`Ordering - POST /api/orders with a ${digits}-digit card number creates the order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
      const buyer = await testData.users.create();
      const item = await testData.catalogItems.create();
      const asBuyer = orderingApi.as(buyer);

      const status = await asBuyer.createOrderStatus({ ...orderRequest(buyer, [{ item, quantity: 1 }]), cardNumber: '4'.repeat(digits) }, randomUUID());

      expect(status).toBe(200);
      expect(await asBuyer.getOrders()).toHaveLength(1);
    });
  }
});
