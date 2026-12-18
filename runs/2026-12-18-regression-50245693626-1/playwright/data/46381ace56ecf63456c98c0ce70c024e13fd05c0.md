# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, invalid orders >> Ordering - POST /api/orders with an empty country returns 400 and creates no order
- Location: tests/api/ordering.api.spec.ts:491:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 400
Received: 200
```

# Test source

```ts
  397 |   });
  398 | 
  399 |   // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  400 |   // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  401 |   // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
  402 |   test.fixme('Ordering - Order whose payment fails is cancelled', claims('ORD-FX-PAYMENT-FAILED', 'api', {
  403 |     annotation: {
  404 |       type: 'fixme',
  405 |       description: 'No way yet to fail one order\'s payment: PaymentSucceeded is a setting for all of eShop, and setting it ' +
  406 |         'to false would fail every other test\'s order. Unskip once a test can fail its own order\'s payment.',
  407 |     },
  408 |   }), async ({ orderingApi, testData }) => {
  409 |     const buyer = await testData.users.create();
  410 |     const placed = await testData.orders.place({ buyer });
  411 | 
  412 |     // Payment comes after the stock check; a failed payment cancels the order
  413 |     // (`src/Ordering.API/Application/IntegrationEvents/EventHandling/OrderPaymentFailedIntegrationEventHandler.cs`).
  414 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  415 |   });
  416 | 
  417 |   test('Ordering - Order cancelled for lack of stock names the products without stock', claims('ORD-FX-STOCK-REJECTED-DESCRIPTION', 'api'), async ({ orderingApi, testData }) => {
  418 |     const buyer = await testData.users.create();
  419 |     const inStock = await testData.catalogItems.create({ availableStock: 10 });
  420 |     const short = await testData.catalogItems.create({ availableStock: 1 });
  421 |     const placed = await testData.orders.place({ buyer, lines: [{ item: inStock, quantity: 1 }, { item: short, quantity: 2 }] });
  422 |     const asBuyer = orderingApi.as(buyer);
  423 | 
  424 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.cancelled, STATUS_CHANGE_TIMEOUT);
  425 | 
  426 |     const { description } = await asBuyer.getOrder(placed.orderNumber);
  427 |     expect(description).toContain(short.name);
  428 |     expect(description, 'only the product without stock').not.toContain(inStock.name);
  429 |   });
  430 | });
  431 | 
  432 | /** A change to a valid order that makes the Ordering API refuse it, and what it is called in titles. */
  433 | type InvalidOrder = { what: string; change: (order: CreateOrderRequest) => CreateOrderRequest };
  434 | 
  435 | /**
  436 |  * Invalid orders grouped by the row they break: `claims()` takes literal row ids, so each row gets
  437 |  * a loop of its own over its group.
  438 |  */
  439 | const INVALID: Record<'noItems' | 'address' | 'cardNumber' | 'expired' | 'securityNumber' | 'units', InvalidOrder[]> = {
  440 |   noItems: [{ what: 'no items', change: order => ({ ...order, items: [] }) }],
  441 |   address: [
  442 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  443 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  444 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  445 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  446 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  447 |   ],
  448 |   cardNumber: [
  449 |     { what: 'an 11-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(11) }) },
  450 |     { what: 'a 20-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(20) }) },
  451 |   ],
  452 |   expired: [{ what: 'an expired card', change: order => ({ ...order, cardExpiration: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }) }],
  453 |   securityNumber: [
  454 |     { what: 'a 2-character security number', change: order => ({ ...order, cardSecurityNumber: '12' }) },
  455 |     { what: 'a 4-character security number', change: order => ({ ...order, cardSecurityNumber: '1234' }) },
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
> 497 |         expect(status).toBe(400);
      |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  498 |       });
  499 |     });
  500 |   }
  501 |   for (const { what, change } of INVALID.cardNumber) {
  502 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  503 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  504 | 
  505 |       expect(orders, 'no order should be created').toEqual([]);
  506 |       // POST /api/orders answers 200 to an invalid order it refuses
  507 |       await knownBug('issue-2026-12-02-05007', async () => {
  508 |         expect(status).toBe(400);
  509 |       });
  510 |     });
  511 |   }
  512 |   for (const { what, change } of INVALID.expired) {
  513 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-EXPIRED', 'api'), async ({ orderingApi, testData }) => {
  514 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  515 | 
  516 |       expect(orders, 'no order should be created').toEqual([]);
  517 |       // POST /api/orders answers 200 to an invalid order it refuses
  518 |       await knownBug('issue-2026-12-02-05007', async () => {
  519 |         expect(status).toBe(400);
  520 |       });
  521 |     });
  522 |   }
  523 |   for (const { what, change } of INVALID.securityNumber) {
  524 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-SECURITY-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  525 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  526 | 
  527 |       expect(orders, 'no order should be created').toEqual([]);
  528 |       // POST /api/orders answers 200 to an invalid order it refuses
  529 |       await knownBug('issue-2026-12-02-05007', async () => {
  530 |         expect(status).toBe(400);
  531 |       });
  532 |     });
  533 |   }
  534 |   for (const { what, change } of INVALID.units) {
  535 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
  536 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  537 | 
  538 |       expect(orders, 'no order should be created').toEqual([]);
  539 |       // POST /api/orders answers 200 to an invalid order it refuses
  540 |       await knownBug('issue-2026-12-02-05007', async () => {
  541 |         expect(status).toBe(400);
  542 |       });
  543 |     });
  544 |   }
  545 | 
  546 |   // The other side of the card number's 12-to-19-digit boundary.
  547 |   for (const digits of [12, 19]) {
  548 |     test(`Ordering - POST /api/orders with a ${digits}-digit card number creates the order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  549 |       const buyer = await testData.users.create();
  550 |       const item = await testData.catalogItems.create();
  551 |       const asBuyer = orderingApi.as(buyer);
  552 | 
  553 |       const status = await asBuyer.createOrderStatus({ ...orderRequest(buyer, [{ item, quantity: 1 }]), cardNumber: '4'.repeat(digits) }, randomUUID());
  554 | 
  555 |       expect(status).toBe(200);
  556 |       expect(await asBuyer.getOrders()).toHaveLength(1);
  557 |     });
  558 |   }
  559 | });
  560 | 
```