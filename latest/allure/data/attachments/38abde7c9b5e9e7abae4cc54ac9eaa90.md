# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, another buyer's order >> Ordering - POST /api/orders naming another user places the order for the caller
- Location: tests/api/ordering.api.spec.ts:312:3

# Error details

```
Error: no order for the user the body names

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 8

- Array []
+ Array [
+   Object {
+     "date": "2026-12-31T17:07:44.574741Z",
+     "orderNumber": 17,
+     "status": "Submitted",
+     "total": 9.99,
+   },
+ ]
```

# Test source

```ts
  223 |     const item = await testData.catalogItems.create();
  224 |     const order = orderRequest(buyer, [{ item, quantity: 1 }]);
  225 |     const requestId = randomUUID();
  226 |     const asBuyer = orderingApi.as(buyer);
  227 | 
  228 |     await asBuyer.createOrder(order, requestId);
  229 |     await asBuyer.createOrder(order, requestId);
  230 | 
  231 |     // The order is saved before the call returns, so the count is final.
  232 |     expect(await asBuyer.getOrders()).toHaveLength(1);
  233 |   });
  234 | 
  235 |   test('Ordering - PUT /api/orders/cancel cancels a Submitted order', claims('ORD-WRITE-CANCEL', 'api'), async ({ orderingApi, testData }) => {
  236 |     const buyer = await testData.users.create();
  237 |     const placed = await testData.orders.place({ buyer });
  238 |     const asBuyer = orderingApi.as(buyer);
  239 | 
  240 |     await asBuyer.cancelOrder(placed.orderNumber);
  241 | 
  242 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  243 |   });
  244 | 
  245 |   test('Ordering - PUT /api/orders/cancel on a Cancelled order leaves it Cancelled', claims('ORD-WRITE-CANCEL-AGAIN', 'api'), async ({ orderingApi, testData }) => {
  246 |     const buyer = await testData.users.create();
  247 |     const placed = await testData.orders.place({ buyer });
  248 |     const asBuyer = orderingApi.as(buyer);
  249 |     await asBuyer.cancelOrder(placed.orderNumber);
  250 | 
  251 |     // The row is about the order's status, whatever the second call answers.
  252 |     await asBuyer.cancelOrderStatus(placed.orderNumber);
  253 | 
  254 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  255 |   });
  256 | 
  257 |   test('Ordering - PUT /api/orders/ship refuses a Submitted order, which stays Submitted', claims('ORD-VAL-SHIP-NOT-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  258 |     const buyer = await testData.users.create();
  259 |     const placed = await testData.orders.place({ buyer });
  260 |     const asBuyer = orderingApi.as(buyer);
  261 | 
  262 |     const status = await asBuyer.shipOrderStatus(placed.orderNumber);
  263 | 
  264 |     expectRefused(status);
  265 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.submitted);
  266 |   });
  267 | 
  268 |   test('Ordering - PUT /api/orders/ship refuses a Cancelled order, which stays Cancelled', claims('ORD-VAL-SHIP-CANCELLED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  269 |     const buyer = await testData.users.create();
  270 |     const placed = await testData.orders.place({ buyer });
  271 |     const asBuyer = orderingApi.as(buyer);
  272 |     await asBuyer.cancelOrder(placed.orderNumber);
  273 | 
  274 |     const status = await asBuyer.shipOrderStatus(placed.orderNumber);
  275 | 
  276 |     expectRefused(status);
  277 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.cancelled);
  278 |   });
  279 | });
  280 | 
  281 | test.describe("Ordering API, another buyer's order", { tag: '@ordering' }, () => {
  282 |   // Every test reads its order within eShop's one-minute grace period, before it moves on by itself.
  283 | 
  284 |   test("Ordering - GET /api/orders/{orderId} refuses another buyer's order", claims('ORD-AUTHZ-DETAIL-OWN', 'api'), async ({ orderingApi, testData }) => {
  285 |     const owner = await testData.users.create();
  286 |     const other = await testData.users.create();
  287 |     const placed = await testData.orders.place({ buyer: owner });
  288 | 
  289 |     const status = await orderingApi.as(other).getOrderStatus(placed.orderNumber);
  290 | 
  291 |     // GET /api/orders/{orderId} returns any user's order to any logged-in user
  292 |     await knownBug('issue-2026-12-03-23858', async () => {
  293 |       expect([403, 404], 'forbidden, or hidden as not found').toContain(status);
  294 |     });
  295 |   });
  296 | 
  297 |   test("Ordering - PUT /api/orders/cancel by another buyer leaves the order Submitted", claims('ORD-AUTHZ-CANCEL-OWN', 'api'), async ({ orderingApi, testData }) => {
  298 |     const owner = await testData.users.create();
  299 |     const other = await testData.users.create();
  300 |     const placed = await testData.orders.place({ buyer: owner });
  301 | 
  302 |     // The row is about the order's status, whatever the call answers.
  303 |     await orderingApi.as(other).cancelOrderStatus(placed.orderNumber);
  304 | 
  305 |     const { status } = await orderingApi.as(owner).getOrder(placed.orderNumber);
  306 |     // PUT /api/orders/cancel lets any logged-in user cancel another user's order
  307 |     await knownBug('issue-2026-12-03-24653', async () => {
  308 |       expect(status).toBe(ORDER_STATUS.submitted);
  309 |     });
  310 |   });
  311 | 
  312 |   test('Ordering - POST /api/orders naming another user places the order for the caller', claims('ORD-AUTHZ-CREATE-OWN', 'api'), async ({ orderingApi, testData }) => {
  313 |     const caller = await testData.users.create();
  314 |     const named = await testData.users.create();
  315 |     const item = await testData.catalogItems.create();
  316 | 
  317 |     await orderingApi.as(caller).createOrder(orderRequest(named, [{ item, quantity: 1 }]), randomUUID());
  318 | 
  319 |     const namedOrders = await orderingApi.as(named).getOrders();
  320 |     const callerOrders = await orderingApi.as(caller).getOrders();
  321 |     // POST /api/orders places the order for the user named in the body, not the caller
  322 |     await knownBug('issue-2026-12-03-32108', async () => {
> 323 |       expect(namedOrders, 'no order for the user the body names').toEqual([]);
      |                                                                   ^ Error: no order for the user the body names
  324 |       expect(callerOrders, 'one order for the caller').toHaveLength(1);
  325 |     });
  326 |   });
  327 | });
  328 | 
  329 | test.describe('Ordering API, orders eShop moves on', { tag: '@ordering' }, () => {
  330 |   // eShop moves orders on by itself, on a queue shared with every describe that lets orders run;
  331 |   // the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`.
  332 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  333 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  334 | 
  335 |   test('Ordering - PUT /api/orders/ship ships a Paid order', claims('ORD-WRITE-SHIP', 'api'), async ({ orderingApi, testData }) => {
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
```