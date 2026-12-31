# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, invalid orders >> Ordering - POST /api/orders with no items returns 400 and creates no order
- Location: tests/api/ordering.api.spec.ts:477:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 400
Received: 200
```

# Test source

```ts
  383 |   test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
  384 |     annotation: {
  385 |       type: 'fixme',
  386 |       description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
  387 |         'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
  388 |     },
  389 |   }), async ({ orderingApi, testData }) => {
  390 |     const buyer = await testData.users.create();
  391 |     const placed = await testData.orders.place({ buyer });
  392 | 
  393 |     // Payment comes after the stock check; a failed payment cancels the order
  394 |     // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
  395 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  396 |   });
  397 | 
  398 |   test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
  399 |     const buyer = await testData.users.create();
  400 |     const inStock = await testData.catalogItems.create({ availableStock: 10 });
  401 |     const short = await testData.catalogItems.create({ availableStock: 1 });
  402 |     const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
  403 |     const asBuyer = orderingApi.as(buyer);
  404 | 
  405 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  406 | 
  407 |     const { description } = await asBuyer.getOrder(placed.orderNumber);
  408 |     expect(description).toContain(short.name);
  409 |     expect(description, 'only the product without stock').not.toContain(inStock.name);
  410 |   });
  411 | });
  412 | 
  413 | test.describe('Ordering API, the last unit', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  414 |   // Same pipeline and budget as "orders eShop moves on" above. This test's two orders take up to 4
  415 |   // steps: both confirmed and paid when eShop oversells, else one paid (2) and one rejected (1).
  416 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  417 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  418 |   const SETTLED = expect.stringMatching(new RegExp(`^(${ORDER_STATUS.paid}|${ORDER_STATUS.cancelled})$`));
  419 | 
  420 |   test('Ordering - Two orders for the last unit: one is paid, the other cancelled', claims('ORD-FX-STOCK-LAST-UNIT', 'api'), async ({ orderingApi, testData }) => {
  421 |     const buyers = [await testData.users.create(), await testData.users.create()];
  422 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  423 |     // Placed back to back, so both reach stock validation in the same OrderProcessor pass.
  424 |     const placed = await Promise.all(buyers.map(async (buyer) => ({ asBuyer: orderingApi.as(buyer), order: await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }] }) })));
  425 |     const statuses = () => Promise.all(placed.map(async ({ asBuyer, order }) => (await asBuyer.getOrder(order.orderNumber)).status ?? 'none'));
  426 | 
  427 |     // Polls the statuses themselves, so a timeout shows where each order stopped.
  428 |     await expect.poll(statuses, { message: 'both orders paid or cancelled', timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  429 |       .toEqual([SETTLED, SETTLED]);
  430 | 
  431 |     // Both orders are paid: Catalog checks the stock without reserving it.
  432 |     await knownBug('issue-2026-12-18-24858', async () => {
  433 |       expect((await statuses()).sort(), 'one unit in stock, two orders').toEqual([ORDER_STATUS.cancelled, ORDER_STATUS.paid]);
  434 |     });
  435 |   });
  436 | });
  437 | 
  438 | /** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
  439 | type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };
  440 | 
  441 | /**
  442 |  * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
  443 |  * a loop of its own over its group.
  444 |  */
  445 | const INVALID: Record<'noItems' | 'address' | 'units', InvalidOrder[]> = {
  446 |   noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  447 |   address: [
  448 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  449 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  450 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  451 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  452 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  453 |   ],
  454 |   units: [
  455 |     { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
  456 |     { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  457 |   ],
  458 | };
  459 | 
  460 | /**
  461 |  * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
  462 |  * afterwards. The order is created, when it is, before the call returns.
  463 |  */
  464 | async function postInvalidOrder(
  465 |   { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  466 |   change: InvalidOrder['change'],
  467 | ): Promise<{ status: number; orders: unknown[] }> {
  468 |   const buyer = await testData.users.create();
  469 |   const item = await testData.catalogItems.create();
  470 |   const asBuyer = orderingApi.as(buyer);
  471 |   const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  472 |   return { status, orders: await asBuyer.getOrders() };
  473 | }
  474 | 
  475 | test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  476 |   for (const { what, change } of INVALID.noItems) {
  477 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
  478 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  479 | 
  480 |       expect(orders, 'no order should be created').toEqual([]);
  481 |       // POST /api/orders answers 200 to an invalid order it refuses
  482 |       await knownBug('issue-2026-12-02-05007', async () => {
> 483 |         expect(status).toBe(400);
      |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  484 |       });
  485 |     });
  486 |   }
  487 |   for (const { what, change } of INVALID.address) {
  488 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
  489 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  490 | 
  491 |       expect(orders, 'no order should be created').toEqual([]);
  492 |       // POST /api/orders answers 200 to an invalid order it refuses
  493 |       await knownBug('issue-2026-12-02-05007', async () => {
  494 |         expect(status).toBe(400);
  495 |       });
  496 |     });
  497 |   }
  498 |   for (const { what, change } of INVALID.units) {
  499 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
  500 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  501 | 
  502 |       expect(orders, 'no order should be created').toEqual([]);
  503 |       // POST /api/orders answers 200 to an invalid order it refuses
  504 |       await knownBug('issue-2026-12-02-05007', async () => {
  505 |         expect(status).toBe(400);
  506 |       });
  507 |     });
  508 |   }
  509 | });
  510 | 
```