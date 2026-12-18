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
+     "date": "2026-12-18T07:11:51.046321Z",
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
  343 |   // the pipeline. Two describes let orders run: this one (9 steps: four paid at 2 each, one
  344 |   // rejected at 1) and "Order status over time" in `tests/ui/ordering.ui.spec.ts` (6 steps), which
  345 |   // `pnpm test` runs at the same time. Both run three times at once (`--repeat-each=3`): 45 steps,
  346 |   // so the last can wait 90 s + 45 × 10 s = 540 s. Other tests' orders are cancelled while still
  347 |   // submitted, when their user is cleaned up.
  348 |   test.describe.configure({ timeout: 660_000 });
  349 |   const STATUS_CHANGE_TIMEOUT = 570_000;
  350 | 
  351 |   test('Ordering - PUT /api/orders/ship ships a Paid order', claims('ORD-WRITE-SHIP', 'api'), async ({ orderingApi, testData }) => {
  352 |     const buyer = await testData.users.create();
  353 |     const placed = await testData.orders.place({ buyer });
  354 |     const asBuyer = orderingApi.as(buyer);
  355 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  356 | 
  357 |     await asBuyer.shipOrder(placed.orderNumber);
  358 | 
  359 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  360 |   });
  361 | 
  362 |   test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  363 |     const buyer = await testData.users.create();
  364 |     const placed = await testData.orders.place({ buyer });
  365 |     const asBuyer = orderingApi.as(buyer);
  366 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  367 | 
  368 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  369 | 
  370 |     expectRefused(status);
  371 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  372 |   });
  373 | 
  374 |   test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  375 |     const buyer = await testData.users.create();
  376 |     const placed = await testData.orders.place({ buyer });
  377 |     const asBuyer = orderingApi.as(buyer);
  378 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  379 |     await asBuyer.shipOrder(placed.orderNumber);
  380 | 
  381 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  382 | 
  383 |     expectRefused(status);
  384 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  385 |   });
  386 | 
  387 |   test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
  388 |     const buyer = await testData.users.create();
  389 |     const item = await testData.catalogItems.create({ availableStock: 10 });
  390 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });
  391 | 
  392 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  393 | 
  394 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  395 |     await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
  396 |       .toBe(8);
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
```