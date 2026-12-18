# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, invalid orders >> Ordering - POST /api/orders with an item of -1 units returns 400 and creates no order
- Location: tests/api/ordering.api.spec.ts:560:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 400
Received: 200
```

# Test source

```ts
  466 |   address: [
  467 |     { what: 'an empty street', change: order => ({ ...order, street: '' }) },
  468 |     { what: 'an empty city', change: order => ({ ...order, city: '' }) },
  469 |     { what: 'an empty state', change: order => ({ ...order, state: '' }) },
  470 |     { what: 'an empty country', change: order => ({ ...order, country: '' }) },
  471 |     { what: 'an empty zip code', change: order => ({ ...order, zipCode: '' }) },
  472 |   ],
  473 |   cardNumber: [
  474 |     { what: 'an 11-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(11) }) },
  475 |     { what: 'a 20-digit card number', change: order => ({ ...order, cardNumber: '1'.repeat(20) }) },
  476 |   ],
  477 |   expired: [{ what: 'an expired card', change: order => ({ ...order, cardExpiration: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }) }],
  478 |   securityNumber: [
  479 |     { what: 'a 2-character security number', change: order => ({ ...order, cardSecurityNumber: '12' }) },
  480 |     { what: 'a 4-character security number', change: order => ({ ...order, cardSecurityNumber: '1234' }) },
  481 |   ],
  482 |   units: [
  483 |     { what: 'an item of 0 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: 0 })) }) },
  484 |     { what: 'an item of -1 units', change: order => ({ ...order, items: (order.items ?? []).map(line => ({ ...line, quantity: -1 })) }) },
  485 |   ],
  486 | };
  487 | 
  488 | /**
  489 |  * Posts a valid order changed by `change`, as a new buyer: the status, and the buyer's orders
  490 |  * afterwards. The order is created, when it is, before the call returns.
  491 |  */
  492 | async function postInvalidOrder(
  493 |   { orderingApi, testData }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'orderingApi' | 'testData'>,
  494 |   change: InvalidOrder['change'],
  495 | ): Promise<{ status: number; orders: unknown[] }> {
  496 |   const buyer = await testData.users.create();
  497 |   const item = await testData.catalogItems.create();
  498 |   const asBuyer = orderingApi.as(buyer);
  499 |   const status = await asBuyer.createOrderStatus(change(orderRequest(buyer, [{ item, quantity: 1 }])), randomUUID());
  500 |   return { status, orders: await asBuyer.getOrders() };
  501 | }
  502 | 
  503 | test.describe('Ordering API, invalid orders', { tag: '@ordering' }, () => {
  504 |   for (const { what, change } of INVALID.noItems) {
  505 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-NO-ITEMS', 'api'), async ({ orderingApi, testData }) => {
  506 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  507 | 
  508 |       expect(orders, 'no order should be created').toEqual([]);
  509 |       // POST /api/orders answers 200 to an invalid order it refuses
  510 |       await knownBug('issue-2026-12-02-05007', async () => {
  511 |         expect(status).toBe(400);
  512 |       });
  513 |     });
  514 |   }
  515 |   for (const { what, change } of INVALID.address) {
  516 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ADDRESS-REQUIRED', 'api'), async ({ orderingApi, testData }) => {
  517 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  518 | 
  519 |       expect(orders, 'no order should be created').toEqual([]);
  520 |       // POST /api/orders answers 200 to an invalid order it refuses
  521 |       await knownBug('issue-2026-12-02-05007', async () => {
  522 |         expect(status).toBe(400);
  523 |       });
  524 |     });
  525 |   }
  526 |   for (const { what, change } of INVALID.cardNumber) {
  527 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  528 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  529 | 
  530 |       expect(orders, 'no order should be created').toEqual([]);
  531 |       // POST /api/orders answers 200 to an invalid order it refuses
  532 |       await knownBug('issue-2026-12-02-05007', async () => {
  533 |         expect(status).toBe(400);
  534 |       });
  535 |     });
  536 |   }
  537 |   for (const { what, change } of INVALID.expired) {
  538 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-CARD-EXPIRED', 'api'), async ({ orderingApi, testData }) => {
  539 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  540 | 
  541 |       expect(orders, 'no order should be created').toEqual([]);
  542 |       // POST /api/orders answers 200 to an invalid order it refuses
  543 |       await knownBug('issue-2026-12-02-05007', async () => {
  544 |         expect(status).toBe(400);
  545 |       });
  546 |     });
  547 |   }
  548 |   for (const { what, change } of INVALID.securityNumber) {
  549 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-SECURITY-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  550 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  551 | 
  552 |       expect(orders, 'no order should be created').toEqual([]);
  553 |       // POST /api/orders answers 200 to an invalid order it refuses
  554 |       await knownBug('issue-2026-12-02-05007', async () => {
  555 |         expect(status).toBe(400);
  556 |       });
  557 |     });
  558 |   }
  559 |   for (const { what, change } of INVALID.units) {
  560 |     test(`Ordering - POST /api/orders with ${what} returns 400 and creates no order`, claims('ORD-VAL-CREATE-ZERO-UNITS', 'api'), async ({ orderingApi, testData }) => {
  561 |       const { status, orders } = await postInvalidOrder({ orderingApi, testData }, change);
  562 | 
  563 |       expect(orders, 'no order should be created').toEqual([]);
  564 |       // POST /api/orders answers 200 to an invalid order it refuses
  565 |       await knownBug('issue-2026-12-02-05007', async () => {
> 566 |         expect(status).toBe(400);
      |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  567 |       });
  568 |     });
  569 |   }
  570 | 
  571 |   // The other side of the card number's 12-to-19-digit boundary.
  572 |   for (const digits of [12, 19]) {
  573 |     test(`Ordering - POST /api/orders with a ${digits}-digit card number creates the order`, claims('ORD-VAL-CREATE-CARD-NUMBER-LENGTH', 'api'), async ({ orderingApi, testData }) => {
  574 |       const buyer = await testData.users.create();
  575 |       const item = await testData.catalogItems.create();
  576 |       const asBuyer = orderingApi.as(buyer);
  577 | 
  578 |       const status = await asBuyer.createOrderStatus({ ...orderRequest(buyer, [{ item, quantity: 1 }]), cardNumber: '4'.repeat(digits) }, randomUUID());
  579 | 
  580 |       expect(status).toBe(200);
  581 |       expect(await asBuyer.getOrders()).toHaveLength(1);
  582 |     });
  583 |   }
  584 | });
  585 | 
```