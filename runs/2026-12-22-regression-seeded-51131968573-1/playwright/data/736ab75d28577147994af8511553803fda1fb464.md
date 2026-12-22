# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/webhooks.api.spec.ts >> Webhooks, order-paid notifications >> Webhooks - Each notification carries its own subscription's token
- Location: tests/api/webhooks.api.spec.ts:326:3

# Error details

```
Error: the tokens on order 32's notifications, one per subscription

the tokens on order 32's notifications, one per subscription

expect(received).toEqual(expected) // deep equality

- Expected  - 4
+ Received  + 1

- Array [
-   "webhook-first-token-678d40a2",
-   "webhook-second-token-c574e00f",
- ]
+ Array []

Call Log:
- Timeout 450000ms exceeded while waiting on the predicate
```

# Test source

```ts
  234 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  235 | 
  236 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.url] });
  237 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  238 |   });
  239 | 
  240 |   test('Webhooks - POST /api/webhooks returns 400 naming the grant address when it is not absolute', claims('WHK-VAL-GRANT-URL', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  241 |     const request = { ...webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')), grantUrl: RELATIVE_ADDRESS };
  242 | 
  243 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  244 | 
  245 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.grantUrl] });
  246 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  247 |   });
  248 | 
  249 |   test('Webhooks - POST /api/webhooks with an empty request returns 400 naming the partner address, grant address and event', claims('WHK-VAL-EMPTY-REQUEST', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi }) => {
  250 |     const result = await webhooksApi.createSubscriptionInvalidFields({});
  251 | 
  252 |     expect(result.status).toBe(400);
  253 |     expect(new Set(result.invalidFields)).toEqual(new Set([REQUEST_FIELD.url, REQUEST_FIELD.grantUrl, REQUEST_FIELD.event]));
  254 |   });
  255 | });
  256 | 
  257 | test.describe('Webhooks API, event validation', { tag: '@webhooks' }, () => {
  258 |   test.use({ user: 'new' });
  259 | 
  260 |   test('Webhooks - POST /api/webhooks returns 400 naming the event for an event name eShop does not have', claims('WHK-VAL-EVENT-UNKNOWN', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  261 |     const request = webhookPartner.subscriptionRequest('OrderDelivered', uniqueName('webhook-token'));
  262 | 
  263 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  264 | 
  265 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
  266 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  267 |   });
  268 | 
  269 |   test('Webhooks - POST /api/webhooks returns 400 naming the event for an event number eShop does not have', claims('WHK-VAL-EVENT-NUMBER', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  270 |     const request = webhookPartner.subscriptionRequest(String(NO_SUCH_EVENT_NUMBER), uniqueName('webhook-token'));
  271 | 
  272 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  273 | 
  274 |     // Known bug: an undefined event number passes validation and is subscribed.
  275 |     await knownBug('issue-2026-12-21-46607', async () => {
  276 |       expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
  277 |       expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  278 |     });
  279 |   });
  280 | });
  281 | 
  282 | /**
  283 |  * Waits for a notification about an order eShop moves on by itself. eShop pays each order on its
  284 |  * own, on a queue shared with every describe that lets orders run; the budget and what counts
  285 |  * toward it are in `ORDER_PIPELINE_TIMEOUT`. The wait can't end before the grace period (a minute)
  286 |  * and the 30 s checks for due orders, so it checks every 5 s like the suite's other order-pipeline
  287 |  * waits, rather than once a second.
  288 |  */
  289 | const ORDER_NOTIFICATION_POLL = { timeout: ORDER_PIPELINE_TIMEOUT, intervals: [5_000] };
  290 | 
  291 | // The critical flow "A paid order notifies webhook subscribers": a partner subscribes with its
  292 | // token, a buyer's order goes through eShop's whole pipeline (grace period, stock check, payment),
  293 | // and the partner is told the order is paid, with the token that shows it comes from eShop. The
  294 | // order is placed through the Ordering API, the call the web app's checkout makes
  295 | // (`src/WebApp/Services/BasketState.cs:92-107`); the storefront checkout itself is "Buying, critical".
  296 | test.describe('Webhooks, order-paid notifications, critical', { tag: ['@webhooks', '@ordering', '@critical'] }, () => {
  297 |   test.use({ user: 'new' });
  298 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  299 | 
  300 |   test('Webhooks - An order-paid subscriber receives OrderPaid with its token, the order number, products and units', claims('WHK-FX-ORDER-PAID', 'api'), async ({ webhooksApi, webhookPartner, orderingApi, testData }) => {
  301 |     const token = uniqueName('webhook-token');
  302 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));
  303 | 
  304 |     const placed = await testData.orders.place();
  305 | 
  306 |     // eShop doesn't promise the order of the stock items, so both sides are sorted the same way.
  307 |     const sorted = (items: unknown) => (Array.isArray(items) ? [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : items);
  308 |     const stockItems = sorted(placed.lines.map(({ item, quantity }) => ({ ProductId: item.id, Units: quantity })));
  309 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map((notification) => ({ type: notification.type, token: notification.token, orderId: notification.payload['OrderId'], stockItems: sorted(notification.payload['OrderStockItems']) })), { ...ORDER_NOTIFICATION_POLL, message: `one OrderPaid notification for order ${placed.orderNumber}, with its token and exactly its products and units` })
  310 |       .toEqual([{ type: 'OrderPaid', token, orderId: placed.orderNumber, stockItems }]);
  311 |     // Webhooks hears of the payment once Ordering has saved it, so what the partner was told is what Ordering records.
  312 |     expect((await orderingApi.getOrder(placed.orderNumber)).status, `order ${placed.orderNumber} in Ordering once the partner is notified`).toBe(ORDER_STATUS.paid);
  313 |   });
  314 | });
  315 | 
  316 | test.describe('Webhooks, order-paid notifications', { tag: ['@webhooks', '@ordering'] }, () => {
  317 |   test.use({ user: 'new' });
  318 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  319 |   // eShop posts one event's notification to every subscription it selects at once
  320 |   // (`src/Webhooks.API/Services/WebhooksSender.cs:9-10`, Task.WhenAll), so a notification that
  321 |   // shouldn't arrive would come with the one that does. The window covers a local delivery with a
  322 |   // wide margin.
  323 |   const SAME_SEND_WINDOW_MS = 5_000;
  324 |   const poll = ORDER_NOTIFICATION_POLL;
  325 | 
  326 |   test("Webhooks - Each notification carries its own subscription's token", claims('WHK-FX-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  327 |     // Two subscriptions, so a token sent to the wrong one shows.
  328 |     const tokens = [uniqueName('webhook-first-token'), uniqueName('webhook-second-token')].sort();
  329 |     for (const token of tokens) await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));
  330 | 
  331 |     const placed = await testData.orders.place();
  332 | 
  333 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token).sort(), { ...poll, message: `the tokens on order ${placed.orderNumber}'s notifications, one per subscription` })
> 334 |       .toEqual(tokens);
      |        ^ Error: the tokens on order 32's notifications, one per subscription
  335 |   });
  336 | 
  337 |   test('Webhooks - A notification for a subscription made without a token carries no token', claims('WHK-FX-NO-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  338 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid'));
  339 | 
  340 |     const placed = await testData.orders.place();
  341 | 
  342 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => ({ type: notification.type, token: notification.token })), { ...poll, message: `order ${placed.orderNumber}'s notification, with no token` })
  343 |       .toEqual([{ type: 'OrderPaid', token: undefined }]);
  344 |   });
  345 | 
  346 |   test("Webhooks - A subscriber is notified of another buyer's paid order", claims('WHK-FX-ANY-BUYER', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  347 |     const otherBuyer = await testData.users.create();
  348 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  349 | 
  350 |     const placed = await testData.orders.place({ buyer: otherBuyer });
  351 | 
  352 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.type), { ...poll, message: `the OrderPaid notification for ${otherBuyer.username}'s order ${placed.orderNumber}` })
  353 |       .toEqual(['OrderPaid']);
  354 |   });
  355 | 
  356 |   test('Webhooks - An order-shipped subscription receives nothing when an order is paid', claims('WHK-FX-ONLY-ITS-EVENT', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  357 |     const shippedToken = uniqueName('webhook-shipped-token');
  358 |     const paidToken = uniqueName('webhook-paid-token');
  359 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', shippedToken));
  360 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', paidToken));
  361 | 
  362 |     const placed = await testData.orders.place();
  363 | 
  364 |     const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
  365 |     // Precondition: the order-paid subscription's notification has been sent.
  366 |     await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s OrderPaid notification` }).toContain(paidToken);
  367 |     await expectToStay(async () => tokensNotified().filter(token => token === shippedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the order-shipped subscription' });
  368 |   });
  369 | 
  370 |   test('Webhooks - A deleted subscription receives no more notifications', claims('WHK-FX-DELETED-STOPS', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  371 |     const keptToken = uniqueName('webhook-kept-token');
  372 |     const deletedToken = uniqueName('webhook-deleted-token');
  373 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', keptToken));
  374 |     const deletedId = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', deletedToken));
  375 |     await webhooksApi.deleteSubscription(deletedId);
  376 | 
  377 |     const placed = await testData.orders.place();
  378 | 
  379 |     const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
  380 |     // Precondition: the subscription that stayed has been sent the notification.
  381 |     await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s notification to the subscription that stayed` }).toContain(keptToken);
  382 |     await expectToStay(async () => tokensNotified().filter(token => token === deletedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the deleted subscription' });
  383 |   });
  384 | });
  385 | 
  386 | test.describe('Webhooks, order-shipped notifications', { tag: ['@webhooks', '@ordering'] }, () => {
  387 |   test.use({ user: 'new' });
  388 |   // An order can be shipped only once paid, which eShop does on a queue shared with every describe
  389 |   // that lets orders run; the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`.
  390 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  391 |   // Shipping publishes the event as the request saves it, and Webhooks posts the notification as
  392 |   // soon as it handles it: seen live within a second. The timeout covers a loaded local eShop.
  393 |   const SHIPPED_NOTIFICATION_TIMEOUT = 30_000;
  394 | 
  395 |   test('Webhooks - An order-shipped subscriber receives OrderShipped with the order number, status Shipped and buyer name', claims('WHK-FX-ORDER-SHIPPED', 'api'), async ({ webhooksApi, webhookPartner, orderingApi, testData, loggedInUser }) => {
  396 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', uniqueName('webhook-token')));
  397 |     const placed = await testData.orders.place();
  398 |     await waitForOrderStatus(orderingApi, placed.orderNumber, ORDER_STATUS.paid, ORDER_PIPELINE_TIMEOUT);
  399 | 
  400 |     await orderingApi.shipOrder(placed.orderNumber);
  401 | 
  402 |     // The buyer's name is the one the order was placed with: Ordering stores it with the buyer.
  403 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(({ type, payload }) => ({ type, orderId: payload['OrderId'], status: payload['OrderStatus'], buyerName: payload['BuyerName'] })), { timeout: SHIPPED_NOTIFICATION_TIMEOUT, intervals: [1_000], message: `one OrderShipped notification for order ${placed.orderNumber}` })
  404 |       .toEqual([{ type: 'OrderShipped', orderId: placed.orderNumber, status: ORDER_STATUS.shipped, buyerName: loggedInUser.username }]);
  405 |   });
  406 | });
  407 | 
  408 | test.describe('Webhooks, price-change notifications', { tag: ['@webhooks', '@catalog'] }, () => {
  409 |   test.use({ user: 'new' });
  410 |   // The Catalog API publishes the price change as the update request saves it
  411 |   // (`src/Catalog.API/Apis/CatalogApi.cs:396-405`), and Webhooks posts a notification as soon as it
  412 |   // handles an event: seen live within a second for order-shipped. The timeout covers a loaded
  413 |   // local eShop and keeps the test inside the default test timeout.
  414 |   const PRICE_CHANGE_NOTIFICATION_TIMEOUT = 15_000;
  415 | 
  416 |   test('Webhooks - A price-change subscriber receives CatalogItemPriceChange with the item and its new price', claims('WHK-FX-PRICE-CHANGE', 'api'), async ({ webhooksApi, webhookPartner, catalogApi, testData }) => {
  417 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('CatalogItemPriceChange', uniqueName('webhook-token')));
  418 |     const item = await testData.catalogItems.create({ price: 23.4 });
  419 |     const newPrice = 27.9;
  420 | 
  421 |     await catalogApi.updateItem(item.id, { price: newPrice });
  422 | 
  423 |     // Known bug: Webhooks handles the price-change event without notifying anyone.
  424 |     await knownBug('issue-2026-12-21-39963', async () => {
  425 |       await expect.poll(() => webhookPartner.notificationsAboutCatalogItem(item.id).map(({ type, payload }) => ({ type, productId: payload['ProductId'], newPrice: payload['NewPrice'] })), { timeout: PRICE_CHANGE_NOTIFICATION_TIMEOUT, intervals: [1_000], message: `one CatalogItemPriceChange notification for catalog item ${item.id}` })
  426 |         .toEqual([{ type: 'CatalogItemPriceChange', productId: item.id, newPrice }]);
  427 |     });
  428 |   });
  429 | });
  430 | 
  431 | test.describe('Webhooks API, deleting', { tag: '@webhooks' }, () => {
  432 |   test.use({ user: 'new' });
  433 | 
  434 |   test('Webhooks - DELETE /api/webhooks/{id} returns 202 and the subscription reads as not found', claims('WHK-WRITE-DELETE', 'api'), async ({ webhooksApi, webhookPartner }) => {
```