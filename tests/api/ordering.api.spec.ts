import { randomUUID } from 'node:crypto';
import { claims, expect, test } from '../../fixtures/test';
import { orderRequest } from '../../helpers/api/ordering';

/** What eShop reads an empty `x-requestid` as: the empty GUID (`Guid.Empty`). */
const EMPTY_REQUEST_ID = '00000000-0000-0000-0000-000000000000';
/** An order number no order has: eShop's ids are ints counting up from 1. */
const NO_SUCH_ORDER = 2_147_483_647;

test.describe('Ordering API, no token', () => {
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

test.describe('Ordering API, reads', () => {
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
});

test.describe('Ordering API, a buyer of its own', () => {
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
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe('Submitted');
  });

  test('Ordering - PUT /api/orders/ship with an empty request id returns 400 and leaves the order Submitted', claims('ORD-VAL-SHIP-EMPTY-REQUEST-ID', 'api'), async ({ orderingApi, testData }) => {
    const buyer = await testData.users.create();
    const placed = await testData.orders.place({ buyer });
    const asBuyer = orderingApi.as(buyer);

    const status = await asBuyer.shipOrderStatus(placed.orderNumber, EMPTY_REQUEST_ID);

    expect(status).toBe(400);
    // Read within eShop's one-minute grace period, before the order moves on by itself.
    expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe('Submitted');
  });
});
