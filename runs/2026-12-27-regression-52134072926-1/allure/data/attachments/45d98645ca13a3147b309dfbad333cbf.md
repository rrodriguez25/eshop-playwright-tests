# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, the last unit >> Ordering - Two orders for the last unit: one is paid, the other cancelled
- Location: tests/api/ordering.api.spec.ts:434:3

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
  347 |     const buyer = await testData.users.create();
  348 |     const placed = await testData.orders.place({ buyer });
  349 |     const asBuyer = orderingApi.as(buyer);
  350 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  351 | 
  352 |     await asBuyer.shipOrder(placed.orderNumber);
  353 | 
  354 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  355 |   });
  356 | 
  357 |   test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  358 |     const buyer = await testData.users.create();
  359 |     const placed = await testData.orders.place({ buyer });
  360 |     const asBuyer = orderingApi.as(buyer);
  361 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  362 | 
  363 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  364 | 
  365 |     expectRefused(status);
  366 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  367 |   });
  368 | 
  369 |   test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  370 |     const buyer = await testData.users.create();
  371 |     const placed = await testData.orders.place({ buyer });
  372 |     const asBuyer = orderingApi.as(buyer);
  373 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  374 |     await asBuyer.shipOrder(placed.orderNumber);
  375 | 
  376 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  377 | 
  378 |     expectRefused(status);
  379 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  380 |   });
  381 | 
  382 |   test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
  383 |     const buyer = await testData.users.create();
  384 |     const item = await testData.catalogItems.create({ availableStock: 10 });
  385 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });
  386 | 
  387 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  388 | 
  389 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  390 |     await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
  391 |       .toBe(8);
  392 |   });
  393 | 
  394 |   // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  395 |   // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  396 |   // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
  397 |   test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
  398 |     annotation: {
  399 |       type: 'fixme',
  400 |       description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
  401 |         'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
  402 |     },
  403 |   }), async ({ orderingApi, testData }) => {
  404 |     const buyer = await testData.users.create();
  405 |     const placed = await testData.orders.place({ buyer });
  406 | 
  407 |     // Payment comes after the stock check; a failed payment cancels the order
  408 |     // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
  409 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  410 |   });
  411 | 
  412 |   test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
  413 |     const buyer = await testData.users.create();
  414 |     const inStock = await testData.catalogItems.create({ availableStock: 10 });
  415 |     const short = await testData.catalogItems.create({ availableStock: 1 });
  416 |     const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
  417 |     const asBuyer = orderingApi.as(buyer);
  418 | 
  419 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  420 | 
  421 |     const { description } = await asBuyer.getOrder(placed.orderNumber);
  422 |     expect(description).toContain(short.name);
  423 |     expect(description, 'only the product without stock').not.toContain(inStock.name);
  424 |   });
  425 | });
  426 | 
  427 | test.describe('Ordering API, the last unit', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  428 |   // Same pipeline and budget as "orders eShop moves on" above. This test's two orders take up to 4
  429 |   // steps: both confirmed and paid when eShop oversells, else one paid (2) and one rejected (1).
  430 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  431 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  432 |   const SETTLED = expect.stringMatching(new RegExp(`^(${ORDER_STATUS.paid}|${ORDER_STATUS.cancelled})$`));
  433 | 
  434 |   test('Ordering - Two orders for the last unit: one is paid, the other cancelled', claims('ORD-FX-STOCK-LAST-UNIT', 'api'), async ({ orderingApi, testData }) => {
  435 |     const buyers = [await testData.users.create(), await testData.users.create()];
  436 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  437 |     // Placed back to back, so both reach stock validation in the same OrderProcessor pass.
  438 |     const placed = await Promise.all(buyers.map(async (buyer) => ({ asBuyer: orderingApi.as(buyer), order: await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }] }) })));
  439 |     const statuses = () => Promise.all(placed.map(async ({ asBuyer, order }) => (await asBuyer.getOrder(order.orderNumber)).status ?? 'none'));
  440 | 
  441 |     // Polls the statuses themselves, so a timeout shows where each order stopped.
  442 |     await expect.poll(statuses, { message: 'both orders paid or cancelled', timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  443 |       .toEqual([SETTLED, SETTLED]);
  444 | 
  445 |     // Both orders are paid: Catalog checks the stock without reserving it.
  446 |     await knownBug('issue-2026-12-18-24858', async () => {
> 447 |       expect((await statuses()).sort(), 'one unit in stock, two orders').toEqual([ORDER_STATUS.cancelled, ORDER_STATUS.paid]);
      |                                                                          ^ Error: one unit in stock, two orders
  448 |     });
  449 |   });
  450 | });
  451 | 
  452 | /** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
  453 | type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };
  454 | 
  455 | /**
  456 |  * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
  457 |  * a loop of its own over its group.
  458 |  */
  459 | const INVALID: Record<'noItems' | 'address' | 'cardNumber' | 'expired' | 'securityNumber' | 'units', InvalidOrder[]> = {
  460 |   noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  461 |   address: [
  462 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  463 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  464 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  465 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  466 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  467 |   ],
  468 |   cardNumber: [
  469 |     { what: 'an 11-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(11) }) },
  470 |     { what: 'a 20-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(20) }) },
  471 |   ],
  472 |   expired: [{ what: 'an expired card', change: order => ({ ...order, cardExpiration: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }) }],
  473 |   securityNumber: [
  474 |     { what: 'a 2-character security number', change: order => ({ ...order, cardSecurityNumber: '12' }) },
  475 |     { what: 'a 4-character security number', change: order => ({ ...order, cardSecurityNumber: '1234' }) },
  476 |   ],
  477 |   units: [
  478 |     { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
  479 |     { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  480 |   ],
  481 | };
  482 | 
  483 | /**
  484 |  * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
  485 |  * afterwards. The order is created, when it is, before the call returns.
  486 |  */
  487 | async function postInvalidOrder(
  488 |   { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  489 |   change: InvalidOrder['change'],
  490 | ): Promise<{ status: number; orders: unknown[] }> {
  491 |   const buyer = await testData.users.create();
  492 |   const item = await testData.catalogItems.create();
  493 |   const asBuyer = orderingApi.as(buyer);
  494 |   const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  495 |   return { status, orders: await asBuyer.getOrders() };
  496 | }
  497 | 
  498 | test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  499 |   for (const { what, change } of INVALID.noItems) {
  500 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
  501 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  502 | 
  503 |       expect(orders, 'no order should be created').toEqual([]);
  504 |       // POST /api/orders answers 200 to an invalid order it refuses
  505 |       await knownBug('issue-2026-12-02-05007', async () => {
  506 |         expect(status).toBe(400);
  507 |       });
  508 |     });
  509 |   }
  510 |   for (const { what, change } of INVALID.address) {
  511 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
  512 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  513 | 
  514 |       expect(orders, 'no order should be created').toEqual([]);
  515 |       // POST /api/orders answers 200 to an invalid order it refuses
  516 |       await knownBug('issue-2026-12-02-05007', async () => {
  517 |         expect(status).toBe(400);
  518 |       });
  519 |     });
  520 |   }
  521 |   for (const { what, change } of INVALID.cardNumber) {
  522 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  523 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  524 | 
  525 |       expect(orders, 'no order should be created').toEqual([]);
  526 |       // POST /api/orders answers 200 to an invalid order it refuses
  527 |       await knownBug('issue-2026-12-02-05007', async () => {
  528 |         expect(status).toBe(400);
  529 |       });
  530 |     });
  531 |   }
  532 |   for (const { what, change } of INVALID.expired) {
  533 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-EXPIRED', 'api'), async ({ orderingApi, testData }) => {
  534 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  535 | 
  536 |       expect(orders, 'no order should be created').toEqual([]);
  537 |       // POST /api/orders answers 200 to an invalid order it refuses
  538 |       await knownBug('issue-2026-12-02-05007', async () => {
  539 |         expect(status).toBe(400);
  540 |       });
  541 |     });
  542 |   }
  543 |   for (const { what, change } of INVALID.securityNumber) {
  544 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-SECURITY-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  545 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  546 | 
  547 |       expect(orders, 'no order should be created').toEqual([]);
```