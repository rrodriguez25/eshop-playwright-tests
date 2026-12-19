# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, another buyer's order >> Ordering - POST /api/orders naming another user places the order for the caller
- Location: tests/api/ordering.api.spec.ts:323:3

# Error details

```
Error: no order for the user the body names

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 8

- Array []
+ Array [
+   Object {
+     "date": "2026-12-19T05:39:09.400461Z",
+     "orderNumber": 16,
+     "status": "Submitted",
+     "total": 9.99,
+   },
+ ]
```

# Test source

```ts
  234 |     const item = await testData.catalogItems.create();
  235 |     const order = orderRequest(buyer, [{ item, quantity: 1 }]);
  236 |     const requestId = randomUUID();
  237 |     const asBuyer = orderingApi.as(buyer);
  238 | 
  239 |     await asBuyer.createOrder(order, requestId);
  240 |     await asBuyer.createOrder(order, requestId);
  241 | 
  242 |     // The order is saved before the call returns, so the count is final.
  243 |     expect(await asBuyer.getOrders()).toHaveLength(1);
  244 |   });
  245 | 
  246 |   test('Ordering - PUT /api/orders/cancel cancels a Submitted order', claims('ORD-WRITE-CANCEL', 'api'), async ({ orderingApi, testData }) => {
  247 |     const buyer = await testData.users.create();
  248 |     const placed = await testData.orders.place({ buyer });
  249 |     const asBuyer = orderingApi.as(buyer);
  250 | 
  251 |     await asBuyer.cancelOrder(placed.orderNumber);
  252 | 
  253 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  254 |   });
  255 | 
  256 |   test('Ordering - PUT /api/orders/cancel on a Cancelled order leaves it Cancelled', claims('ORD-WRITE-CANCEL-AGAIN', 'api'), async ({ orderingApi, testData }) => {
  257 |     const buyer = await testData.users.create();
  258 |     const placed = await testData.orders.place({ buyer });
  259 |     const asBuyer = orderingApi.as(buyer);
  260 |     await asBuyer.cancelOrder(placed.orderNumber);
  261 | 
  262 |     // The row is about the order's status, whatever the second call answers.
  263 |     await asBuyer.cancelOrderStatus(placed.orderNumber);
  264 | 
  265 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  266 |   });
  267 | 
  268 |   test('Ordering - PUT /api/orders/ship refuses a Submitted order, which stays Submitted', claims('ORD-VAL-SHIP-NOT-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  269 |     const buyer = await testData.users.create();
  270 |     const placed = await testData.orders.place({ buyer });
  271 |     const asBuyer = orderingApi.as(buyer);
  272 | 
  273 |     const status = await asBuyer.shipOrderStatus(placed.orderNumber);
  274 | 
  275 |     expectRefused(status);
  276 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  277 |   });
  278 | 
  279 |   test('Ordering - PUT /api/orders/ship refuses a Cancelled order, which stays Cancelled', claims('ORD-VAL-SHIP-CANCELLED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  280 |     const buyer = await testData.users.create();
  281 |     const placed = await testData.orders.place({ buyer });
  282 |     const asBuyer = orderingApi.as(buyer);
  283 |     await asBuyer.cancelOrder(placed.orderNumber);
  284 | 
  285 |     const status = await asBuyer.shipOrderStatus(placed.orderNumber);
  286 | 
  287 |     expectRefused(status);
  288 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  289 |   });
  290 | });
  291 | 
  292 | test.describe("Ordering API, another buyer's order", { tag: '@ordering' }, () => {
  293 |   // Every test reads its order within eShop's one-minute grace period, before it moves on by itself.
  294 | 
  295 |   test("Ordering - GET /api/orders/{orderId} refuses another buyer's order", claims('ORD-AUTHZ-DETAIL-OWN', 'api'), async ({ orderingApi, testData }) => {
  296 |     const owner = await testData.users.create();
  297 |     const other = await testData.users.create();
  298 |     const placed = await testData.orders.place({ buyer: owner });
  299 | 
  300 |     const status = await orderingApi.as(other).getOrderStatus(placed.orderNumber);
  301 | 
  302 |     // GET /api/orders/{orderId} returns any user's order to any logged-in user
  303 |     await knownBug('issue-2026-12-03-23858', async () => {
  304 |       expect([403, 404], 'forbidden, or hidden as not found').toContain(status);
  305 |     });
  306 |   });
  307 | 
  308 |   test("Ordering - PUT /api/orders/cancel by another buyer leaves the order Submitted", claims('ORD-AUTHZ-CANCEL-OWN', 'api'), async ({ orderingApi, testData }) => {
  309 |     const owner = await testData.users.create();
  310 |     const other = await testData.users.create();
  311 |     const placed = await testData.orders.place({ buyer: owner });
  312 | 
  313 |     // The row is about the order's status, whatever the call answers.
  314 |     await orderingApi.as(other).cancelOrderStatus(placed.orderNumber);
  315 | 
  316 |     const { status } = await orderingApi.as(owner).getOrder(placed.orderNumber);
  317 |     // PUT /api/orders/cancel lets any logged-in user cancel another user's order
  318 |     await knownBug('issue-2026-12-03-24653', async () => {
  319 |       expect(status).toBe(ORDER_STATUS.submitted);
  320 |     });
  321 |   });
  322 | 
  323 |   test('Ordering - POST /api/orders naming another user places the order for the caller', claims('ORD-AUTHZ-CREATE-OWN', 'api'), async ({ orderingApi, testData }) => {
  324 |     const caller = await testData.users.create();
  325 |     const named = await testData.users.create();
  326 |     const item = await testData.catalogItems.create();
  327 | 
  328 |     await orderingApi.as(caller).createOrder(orderRequest(named, [{ item, quantity: 1 }]), randomUUID());
  329 | 
  330 |     const namedOrders = await orderingApi.as(named).getOrders();
  331 |     const callerOrders = await orderingApi.as(caller).getOrders();
  332 |     // POST /api/orders places the order for the user named in the body, not the caller
  333 |     await knownBug('issue-2026-12-03-32108', async () => {
> 334 |       expect(namedOrders, 'no order for the user the body names').toEqual([]);
      |                                                                   ^ Error: no order for the user the body names
  335 |       expect(callerOrders, 'one order for the caller').toHaveLength(1);
  336 |     });
  337 |   });
  338 | });
  339 | 
  340 | test.describe('Ordering API, orders eShop moves on', { tag: '@ordering' }, () => {
  341 |   // eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  342 |   // then 10 s per stock and payment step on Ordering's one event queue, shared by every order in
  343 |   // the pipeline. Five describes let orders run: this one (9 steps: four paid at 2 each, one
  344 |   // rejected at 1), "the last unit" below (4 steps), and in `tests/ui/ordering.ui.spec.ts` "Order
  345 |   // status over time" with its critical sibling (6 steps) and "Buying, critical" (2 steps), which
  346 |   // `pnpm test` runs at the same time. A full run starts them all at once: 21 steps, so the last
  347 |   // can wait 90 s + 21 × 10 s = 300 s. Other tests' orders are cancelled while still
  348 |   // submitted, when their user is cleaned up.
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
```