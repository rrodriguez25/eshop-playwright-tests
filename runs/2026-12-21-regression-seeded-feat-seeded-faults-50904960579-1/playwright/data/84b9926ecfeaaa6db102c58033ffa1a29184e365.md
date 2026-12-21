# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, the last unit >> Ordering - Two orders for the last unit: one is paid, the other cancelled
- Location: tests/api/ordering.api.spec.ts:440:3

# Error details

```
Error: both orders paid or cancelled

both orders paid or cancelled

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Array [
-   StringMatching /^(Paid|Cancelled)$/,
-   StringMatching /^(Paid|Cancelled)$/,
+   "Submitted",
+   "Submitted",
  ]

Call Log:
- Timeout 330000ms exceeded while waiting on the predicate
```

# Test source

```ts
  349 |   test.describe.configure({ timeout: 420_000 });
  350 |   const STATUS_CHANGE_TIMEOUT = 330_000;
  351 | 
  352 |   test('Ordering - PUT /api/orders/ship ships a Paid order', claims('ORD-WRITE-SHIP', 'api'), async ({ orderingApi, testData }) => {
  353 |     const buyer = await testData.users.create();
  354 |     const placed = await testData.orders.place({ buyer });
  355 |     const asBuyer = orderingApi.as(buyer);
  356 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  357 | 
  358 |     await asBuyer.shipOrder(placed.orderNumber);
  359 | 
  360 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  361 |   });
  362 | 
  363 |   test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  364 |     const buyer = await testData.users.create();
  365 |     const placed = await testData.orders.place({ buyer });
  366 |     const asBuyer = orderingApi.as(buyer);
  367 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  368 | 
  369 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  370 | 
  371 |     expectRefused(status);
  372 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  373 |   });
  374 | 
  375 |   test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  376 |     const buyer = await testData.users.create();
  377 |     const placed = await testData.orders.place({ buyer });
  378 |     const asBuyer = orderingApi.as(buyer);
  379 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  380 |     await asBuyer.shipOrder(placed.orderNumber);
  381 | 
  382 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  383 | 
  384 |     expectRefused(status);
  385 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  386 |   });
  387 | 
  388 |   test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
  389 |     const buyer = await testData.users.create();
  390 |     const item = await testData.catalogItems.create({ availableStock: 10 });
  391 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });
  392 | 
  393 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  394 | 
  395 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  396 |     await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
  397 |       .toBe(8);
  398 |   });
  399 | 
  400 |   // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  401 |   // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  402 |   // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
  403 |   test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
  404 |     annotation: {
  405 |       type: 'fixme',
  406 |       description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
  407 |         'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
  408 |     },
  409 |   }), async ({ orderingApi, testData }) => {
  410 |     const buyer = await testData.users.create();
  411 |     const placed = await testData.orders.place({ buyer });
  412 | 
  413 |     // Payment comes after the stock check; a failed payment cancels the order
  414 |     // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
  415 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  416 |   });
  417 | 
  418 |   test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
  419 |     const buyer = await testData.users.create();
  420 |     const inStock = await testData.catalogItems.create({ availableStock: 10 });
  421 |     const short = await testData.catalogItems.create({ availableStock: 1 });
  422 |     const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
  423 |     const asBuyer = orderingApi.as(buyer);
  424 | 
  425 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  426 | 
  427 |     const { description } = await asBuyer.getOrder(placed.orderNumber);
  428 |     expect(description).toContain(short.name);
  429 |     expect(description, 'only the product without stock').not.toContain(inStock.name);
  430 |   });
  431 | });
  432 | 
  433 | test.describe('Ordering API, the last unit', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  434 |   // Same pipeline and budget as "orders eShop moves on" above. This test's two orders take up to 4
  435 |   // steps: both confirmed and paid when eShop oversells, else one paid (2) and one rejected (1).
  436 |   test.describe.configure({ timeout: 420_000 });
  437 |   const STATUS_CHANGE_TIMEOUT = 330_000;
  438 |   const SETTLED = expect.stringMatching(new RegExp(`^(${ORDER_STATUS.paid}|${ORDER_STATUS.cancelled})$`));
  439 | 
  440 |   test('Ordering - Two orders for the last unit: one is paid, the other cancelled', claims('ORD-FX-STOCK-LAST-UNIT', 'api'), async ({ orderingApi, testData }) => {
  441 |     const buyers = [await testData.users.create(), await testData.users.create()];
  442 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  443 |     // Placed back to back, so both reach stock validation in the same OrderProcessor pass.
  444 |     const placed = await Promise.all(buyers.map(async (buyer) => ({ asBuyer: orderingApi.as(buyer), order: await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }] }) })));
  445 |     const statuses = () => Promise.all(placed.map(async ({ asBuyer, order }) => (await asBuyer.getOrder(order.orderNumber)).status ?? 'none'));
  446 | 
  447 |     // Polls the statuses themselves, so a timeout shows where each order stopped.
  448 |     await expect.poll(statuses, { message: 'both orders paid or cancelled', timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
> 449 |       .toEqual([SETTLED, SETTLED]);
      |        ^ Error: both orders paid or cancelled
  450 | 
  451 |     // Both orders are paid: Catalog checks the stock without reserving it.
  452 |     await knownBug('issue-2026-12-18-24858', async () => {
  453 |       expect((await statuses()).sort(), 'one unit in stock, two orders').toEqual([ORDER_STATUS.cancelled, ORDER_STATUS.paid]);
  454 |     });
  455 |   });
  456 | });
  457 | 
  458 | /** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
  459 | type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };
  460 | 
  461 | /**
  462 |  * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
  463 |  * a loop of its own over its group.
  464 |  */
  465 | const INVALID: Record<'noItems' | 'address' | 'cardNumber' | 'expired' | 'securityNumber' | 'units', InvalidOrder[]> = {
  466 |   noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  467 |   address: [
  468 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  469 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  470 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  471 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  472 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  473 |   ],
  474 |   cardNumber: [
  475 |     { what: 'an 11-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(11) }) },
  476 |     { what: 'a 20-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(20) }) },
  477 |   ],
  478 |   expired: [{ what: 'an expired card', change: order => ({ ...order, cardExpiration: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }) }],
  479 |   securityNumber: [
  480 |     { what: 'a 2-character security number', change: order => ({ ...order, cardSecurityNumber: '12' }) },
  481 |     { what: 'a 4-character security number', change: order => ({ ...order, cardSecurityNumber: '1234' }) },
  482 |   ],
  483 |   units: [
  484 |     { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
  485 |     { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  486 |   ],
  487 | };
  488 | 
  489 | /**
  490 |  * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
  491 |  * afterwards. The order is created, when it is, before the call returns.
  492 |  */
  493 | async function postInvalidOrder(
  494 |   { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  495 |   change: InvalidOrder['change'],
  496 | ): Promise<{ status: number; orders: unknown[] }> {
  497 |   const buyer = await testData.users.create();
  498 |   const item = await testData.catalogItems.create();
  499 |   const asBuyer = orderingApi.as(buyer);
  500 |   const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  501 |   return { status, orders: await asBuyer.getOrders() };
  502 | }
  503 | 
  504 | test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  505 |   for (const { what, change } of INVALID.noItems) {
  506 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
  507 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  508 | 
  509 |       expect(orders, 'no order should be created').toEqual([]);
  510 |       // POST /api/orders answers 200 to an invalid order it refuses
  511 |       await knownBug('issue-2026-12-02-05007', async () => {
  512 |         expect(status).toBe(400);
  513 |       });
  514 |     });
  515 |   }
  516 |   for (const { what, change } of INVALID.address) {
  517 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
  518 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  519 | 
  520 |       expect(orders, 'no order should be created').toEqual([]);
  521 |       // POST /api/orders answers 200 to an invalid order it refuses
  522 |       await knownBug('issue-2026-12-02-05007', async () => {
  523 |         expect(status).toBe(400);
  524 |       });
  525 |     });
  526 |   }
  527 |   for (const { what, change } of INVALID.cardNumber) {
  528 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  529 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  530 | 
  531 |       expect(orders, 'no order should be created').toEqual([]);
  532 |       // POST /api/orders answers 200 to an invalid order it refuses
  533 |       await knownBug('issue-2026-12-02-05007', async () => {
  534 |         expect(status).toBe(400);
  535 |       });
  536 |     });
  537 |   }
  538 |   for (const { what, change } of INVALID.expired) {
  539 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-EXPIRED', 'api'), async ({ orderingApi, testData }) => {
  540 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  541 | 
  542 |       expect(orders, 'no order should be created').toEqual([]);
  543 |       // POST /api/orders answers 200 to an invalid order it refuses
  544 |       await knownBug('issue-2026-12-02-05007', async () => {
  545 |         expect(status).toBe(400);
  546 |       });
  547 |     });
  548 |   }
  549 |   for (const { what, change } of INVALID.securityNumber) {
```