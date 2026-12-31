# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, another buyer's order >> Ordering - PUT /api/orders/cancel by another buyer leaves the order Submitted
- Location: tests/api/ordering.api.spec.ts:294:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "Submitted"
Received: "Cancelled"
```

# Test source

```ts
  205 | 
  206 |     const draft = await orderingApi.as(buyer).createDraft({ buyerId: buyer.id, items });
  207 | 
  208 |     expect(draft.orderItems?.map(line => ({ productId: line.productId, units: line.units }))).toEqual([{ productId: item.id, units: 3 }]);
  209 |   });
  210 | 
  211 |   test('Ordering - POST /api/orders merges a product posted twice into one line', claims('ORD-WRITE-CREATE-SAME-PRODUCT', 'api'), async ({ orderingApi, testData }) => {
  212 |     const buyer = await testData.users.create();
  213 |     const item = await testData.catalogItems.create({ price: 4.5 });
  214 | 
  215 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 1 }, { item, quantity: 2 }] });
  216 | 
  217 |     const order = await orderingApi.as(buyer).getOrder(placed.orderNumber);
  218 |     expect(order.orderItems?.map(line => ({ productName: line.productName, units: line.units }))).toEqual([{ productName: item.name, units: 3 }]);
  219 |   });
  220 | 
  221 |   test('Ordering - POST /api/orders twice with one request id creates one order', claims('ORD-WRITE-CREATE-DUPLICATE-REQUEST', 'api'), async ({ orderingApi, testData }) => {
  222 |     const buyer = await testData.users.create();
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
  291 |     expect([403, 404], 'forbidden, or hidden as not found').toContain(status);
  292 |   });
  293 | 
  294 |   test("Ordering - PUT /api/orders/cancel by another buyer leaves the order Submitted", claims('ORD-AUTHZ-CANCEL-OWN', 'api'), async ({ orderingApi, testData }) => {
  295 |     const owner = await testData.users.create();
  296 |     const other = await testData.users.create();
  297 |     const placed = await testData.orders.place({ buyer: owner });
  298 | 
  299 |     // The row is about the order's status, whatever the call answers.
  300 |     await orderingApi.as(other).cancelOrderStatus(placed.orderNumber);
  301 | 
  302 |     const { status } = await orderingApi.as(owner).getOrder(placed.orderNumber);
  303 |     // PUT /api/orders/cancel lets any logged-in user cancel another user's order
  304 |     await knownBug('issue-2026-12-03-24653', async () => {
> 305 |       expect(status).toBe(ORDER_STATUS.submitted);
      |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  306 |     });
  307 |   });
  308 | 
  309 |   test('Ordering - POST /api/orders naming another user places the order for the caller', claims('ORD-AUTHZ-CREATE-OWN', 'api'), async ({ orderingApi, testData }) => {
  310 |     const caller = await testData.users.create();
  311 |     const named = await testData.users.create();
  312 |     const item = await testData.catalogItems.create();
  313 | 
  314 |     await orderingApi.as(caller).createOrder(orderRequest(named, [{ item, quantity: 1 }]), randomUUID());
  315 | 
  316 |     const namedOrders = await orderingApi.as(named).getOrders();
  317 |     const callerOrders = await orderingApi.as(caller).getOrders();
  318 |     // POST /api/orders places the order for the user named in the body, not the caller
  319 |     await knownBug('issue-2026-12-03-32108', async () => {
  320 |       expect(namedOrders, 'no order for the user the body names').toEqual([]);
  321 |       expect(callerOrders, 'one order for the caller').toHaveLength(1);
  322 |     });
  323 |   });
  324 | });
  325 | 
  326 | test.describe('Ordering API, orders eShop moves on', { tag: '@ordering' }, () => {
  327 |   // eShop moves orders on by itself, on a queue shared with every describe that lets orders run;
  328 |   // the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`.
  329 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  330 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  331 | 
  332 |   test('Ordering - PUT /api/orders/ship ships a Paid order', claims('ORD-WRITE-SHIP', 'api'), async ({ orderingApi, testData }) => {
  333 |     const buyer = await testData.users.create();
  334 |     const placed = await testData.orders.place({ buyer });
  335 |     const asBuyer = orderingApi.as(buyer);
  336 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  337 | 
  338 |     await asBuyer.shipOrder(placed.orderNumber);
  339 | 
  340 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  341 |   });
  342 | 
  343 |   test('Ordering - PUT /api/orders/cancel refuses a Paid order, which stays Paid', claims('ORD-VAL-CANCEL-PAID', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  344 |     const buyer = await testData.users.create();
  345 |     const placed = await testData.orders.place({ buyer });
  346 |     const asBuyer = orderingApi.as(buyer);
  347 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  348 | 
  349 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  350 | 
  351 |     expectRefused(status);
  352 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.paid);
  353 |   });
  354 | 
  355 |   test('Ordering - PUT /api/orders/cancel refuses a Shipped order, which stays Shipped', claims('ORD-VAL-CANCEL-SHIPPED', 'api', AWAITING_REFUSAL_FIX), async ({ orderingApi, testData }) => {
  356 |     const buyer = await testData.users.create();
  357 |     const placed = await testData.orders.place({ buyer });
  358 |     const asBuyer = orderingApi.as(buyer);
  359 |     await waitForOrderStatus(asBuyer, placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  360 |     await asBuyer.shipOrder(placed.orderNumber);
  361 | 
  362 |     const status = await asBuyer.cancelOrderStatus(placed.orderNumber);
  363 | 
  364 |     expectRefused(status);
  365 |     expect((await asBuyer.getOrder(placed.orderNumber)).status).toBe(ORDER_STATUS.shipped);
  366 |   });
  367 | 
  368 |   test("Ordering - Paying an order lowers each product's available stock by the units ordered", claims('ORD-FX-STOCK-REMOVED', 'api'), async ({ catalogApi, orderingApi, testData }) => {
  369 |     const buyer = await testData.users.create();
  370 |     const item = await testData.catalogItems.create({ availableStock: 10 });
  371 |     const placed = await testData.orders.place({ buyer, lines: [{ item, quantity: 2 }] });
  372 | 
  373 |     await waitForOrderStatus(orderingApi.as(buyer), placed.orderNumber, ORDER_STATUS.paid, STATUS_CHANGE_TIMEOUT);
  374 | 
  375 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  376 |     await expect.poll(async () => (await catalogApi.getItem(item.id)).availableStock, { message: '10 in stock, 2 ordered', timeout: 30_000 })
  377 |       .toBe(8);
  378 |   });
  379 | 
  380 |   // eShop's payment is a stub: PaymentProcessor fails every order's payment or none, from its
  381 |   // `PaymentOptions:PaymentSucceeded` setting, and never sees the card
  382 |   // (`src/PaymentProcessor/IntegrationEvents/EventHandling/OrderStatusChangedToStockConfirmedIntegrationEventHandler.cs:21-28`).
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
```