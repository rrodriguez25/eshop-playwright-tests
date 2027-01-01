# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, the last unit >> Ordering - Two orders for the last unit: one is paid, the other cancelled
- Location: tests/api/ordering.api.spec.ts:423:3

# Error details

```
Error: one unit in stock, two orders

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
-   "Cancelled",
+   "Paid",
    "Paid",
  ]
```

# Test source

```ts
  336 |     const buyer = await testData.users.create();
  337 |     const placed = await testData.orders.place({ buyer });
  338 |     const asBuyer = orderingApi.as(buyer);
  339 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  340 | 
  341 |     await asBuyer.shipOrder(placed.orderNumber);
  342 | 
  343 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  344 |   });
  345 | 
  346 |   test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  347 |     const buyer = await testData.users.create();
  348 |     const placed = await testData.orders.place({ buyer });
  349 |     const asBuyer = orderingApi.as(buyer);
  350 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  351 | 
  352 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  353 | 
  354 |     expectRefused(status);
  355 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  356 |   });
  357 | 
  358 |   test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  359 |     const buyer = await testData.users.create();
  360 |     const placed = await testData.orders.place({ buyer });
  361 |     const asBuyer = orderingApi.as(buyer);
  362 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  363 |     await asBuyer.shipOrder(placed.orderNumber);
  364 | 
  365 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  366 | 
  367 |     expectRefused(status);
  368 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  369 |   });
  370 | 
  371 |   test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
  372 |     const buyer = await testData.users.create();
  373 |     const item = await testData.catalogItems.create({ availableStock: 10 });
  374 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });
  375 | 
  376 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  377 | 
  378 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  379 |     await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
  380 |       .toBe(8);
  381 |   });
  382 | 
  383 |   // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  384 |   // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  385 |   // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
  386 |   test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
  387 |     annotation: {
  388 |       type: 'fixme',
  389 |       description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
  390 |         'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
  391 |     },
  392 |   }), async ({ orderingApi, testData }) => {
  393 |     const buyer = await testData.users.create();
  394 |     const placed = await testData.orders.place({ buyer });
  395 | 
  396 |     // Payment comes after the stock check; a failed payment cancels the order
  397 |     // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
  398 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  399 |   });
  400 | 
  401 |   test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
  402 |     const buyer = await testData.users.create();
  403 |     const inStock = await testData.catalogItems.create({ availableStock: 10 });
  404 |     const short = await testData.catalogItems.create({ availableStock: 1 });
  405 |     const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
  406 |     const asBuyer = orderingApi.as(buyer);
  407 | 
  408 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  409 | 
  410 |     const { description } = await asBuyer.getOrder(placed.orderNumber);
  411 |     expect(description).toContain(short.name);
  412 |     expect(description, 'only the product without stock').not.toContain(inStock.name);
  413 |   });
  414 | });
  415 | 
  416 | test.describe('Ordering API, the last unit', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  417 |   // Same pipeline and budget as "orders eShop moves on" above. This test's two orders take up to 4
  418 |   // steps: both confirmed and paid when eShop oversells, else one paid (2) and one rejected (1).
  419 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  420 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  421 |   const SETTLED = expect.stringMatching(new RegExp(`^(${ORDER_STATUS.paid}|${ORDER_STATUS.cancelled})$`));
  422 | 
  423 |   test('Ordering - Two orders for the last unit: one is paid, the other cancelled', claims('ORD-FX-STOCK-LAST-UNIT', 'api'), async ({ orderingApi, testData }) => {
  424 |     const buyers = [await testData.users.create(), await testData.users.create()];
  425 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  426 |     // Placed back to back, so both reach stock validation in the same OrderProcessor pass.
  427 |     const placed = await Promise.all(buyers.map(async (buyer) => ({ asBuyer: orderingApi.as(buyer), order: await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }] }) })));
  428 |     const statuses = () => Promise.all(placed.map(async ({ asBuyer, order }) => (await asBuyer.getOrder(order.orderNumber)).status ?? 'none'));
  429 | 
  430 |     // Polls the statuses themselves, so a timeout shows where each order stopped.
  431 |     await expect.poll(statuses, { message: 'both orders paid or cancelled', timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  432 |       .toEqual([SETTLED, SETTLED]);
  433 | 
  434 |     // Both orders are paid: Catalog checks the stock without reserving it.
  435 |     await knownBug('issue-2026-12-18-24858', async () => {
> 436 |       expect((await statuses()).sort(), 'one unit in stock, two orders').toEqual([ORDER_STATUS.cancelled, ORDER_STATUS.paid]);
      |                                                                          ^ Error: one unit in stock, two orders
  437 |     });
  438 |   });
  439 | });
  440 | 
  441 | /** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
  442 | type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };
  443 | 
  444 | /**
  445 |  * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
  446 |  * a loop of its own over its group.
  447 |  */
  448 | const INVALID: Record<'noItems' | 'address' | 'units', InvalidOrder[]> = {
  449 |   noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  450 |   address: [
  451 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  452 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  453 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  454 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  455 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  456 |   ],
  457 |   units: [
  458 |     { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
  459 |     { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  460 |   ],
  461 | };
  462 | 
  463 | /**
  464 |  * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
  465 |  * afterwards. The order is created, when it is, before the call returns.
  466 |  */
  467 | async function postInvalidOrder(
  468 |   { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  469 |   change: InvalidOrder['change'],
  470 | ): Promise<{ status: number; orders: unknown[] }> {
  471 |   const buyer = await testData.users.create();
  472 |   const item = await testData.catalogItems.create();
  473 |   const asBuyer = orderingApi.as(buyer);
  474 |   const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  475 |   return { status, orders: await asBuyer.getOrders() };
  476 | }
  477 | 
  478 | test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  479 |   for (const { what, change } of INVALID.noItems) {
  480 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
  481 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  482 | 
  483 |       expect(orders, 'no order should be created').toEqual([]);
  484 |       // POST /api/orders answers 200 to an invalid order it refuses
  485 |       await knownBug('issue-2026-12-02-05007', async () => {
  486 |         expect(status).toBe(400);
  487 |       });
  488 |     });
  489 |   }
  490 |   for (const { what, change } of INVALID.address) {
  491 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
  492 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  493 | 
  494 |       expect(orders, 'no order should be created').toEqual([]);
  495 |       // POST /api/orders answers 200 to an invalid order it refuses
  496 |       await knownBug('issue-2026-12-02-05007', async () => {
  497 |         expect(status).toBe(400);
  498 |       });
  499 |     });
  500 |   }
  501 |   for (const { what, change } of INVALID.units) {
  502 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
  503 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  504 | 
  505 |       expect(orders, 'no order should be created').toEqual([]);
  506 |       // POST /api/orders answers 200 to an invalid order it refuses
  507 |       await knownBug('issue-2026-12-02-05007', async () => {
  508 |         expect(status).toBe(400);
  509 |       });
  510 |     });
  511 |   }
  512 | });
  513 | 
```