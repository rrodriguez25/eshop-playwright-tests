# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, invalid orders >> Ordering - POST /api/orders with an empty zip code returns 400 and creates no order
- Location: tests/api/ordering.api.spec.ts:517:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 400
Received: 200
```

# Test source

```ts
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
  449 |       .toEqual([SETTLED, SETTLED]);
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
> 523 |         expect(status).toBe(400);
      |                        ^ Error: expect(received).toBe(expected) // Object.is equality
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
  550 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-SECURITY-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  551 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  552 | 
  553 |       expect(orders, 'no order should be created').toEqual([]);
  554 |       // POST /api/orders answers 200 to an invalid order it refuses
  555 |       await knownBug('issue-2026-12-02-05007', async () => {
  556 |         expect(status).toBe(400);
  557 |       });
  558 |     });
  559 |   }
  560 |   for (const { what, change } of INVALID.units) {
  561 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
  562 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  563 | 
  564 |       expect(orders, 'no order should be created').toEqual([]);
  565 |       // POST /api/orders answers 200 to an invalid order it refuses
  566 |       await knownBug('issue-2026-12-02-05007', async () => {
  567 |         expect(status).toBe(400);
  568 |       });
  569 |     });
  570 |   }
  571 | 
  572 |   // The other side of the card number's 12-to-19-digit boundary.
  573 |   for (const digits of [12, 19]) {
  574 |     test(`Ordering - POST /api/orders with a ${digits}-digit card number creates the order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  575 |       const buyer = await testData.users.create();
  576 |       const item = await testData.catalogItems.create();
  577 |       const asBuyer = orderingApi.as(buyer);
  578 | 
  579 |       const status = await asBuyer.createOrderStatus({ ...orderRequest(buyer, [{ item, quantity: 1 }]), cardNumber: '4'.repeat(digits) }, randomUUID());
  580 | 
  581 |       expect(status).toBe(200);
  582 |       expect(await asBuyer.getOrders()).toHaveLength(1);
  583 |     });
  584 |   }
  585 | });
  586 | 
```