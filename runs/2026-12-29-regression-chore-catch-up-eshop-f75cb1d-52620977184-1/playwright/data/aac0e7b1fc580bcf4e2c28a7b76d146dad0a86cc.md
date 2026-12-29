# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/webhooks.api.spec.ts >> Webhooks, price-change notifications >> Webhooks - A price-change subscriber receives CatalogItemPriceChange with the item and its new price
- Location: tests/api/webhooks.api.spec.ts:416:3

# Error details

```
Error: one CatalogItemPriceChange notification for catalog item 30390

one CatalogItemPriceChange notification for catalog item 30390

expect(received).toEqual(expected) // deep equality

- Expected  - 7
+ Received  + 1

- Array [
-   Object {
-     "newPrice": 27.9,
-     "productId": 30390,
-     "type": "CatalogItemPriceChange",
-   },
- ]
+ Array []

Call Log:
- Timeout 15000ms exceeded while waiting on the predicate
```

# Test source

```ts
  326 |   test("Webhooks - Each notification carries its own subscription's token", claims('WHK-FX-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  327 |     // Two subscriptions, so a token sent to the wrong one shows.
  328 |     const tokens = [uniqueName('webhook-first-token'), uniqueName('webhook-second-token')].sort();
  329 |     for (const token of tokens) await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));
  330 | 
  331 |     const placed = await testData.orders.place();
  332 | 
  333 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token).sort(), { ...poll, message: `the tokens on order ${placed.orderNumber}'s notifications, one per subscription` })
  334 |       .toEqual(tokens);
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
> 426 |         .toEqual([{ type: 'CatalogItemPriceChange', productId: item.id, newPrice }]);
      |          ^ Error: one CatalogItemPriceChange notification for catalog item 30390
  427 |     });
  428 |   });
  429 | });
  430 | 
  431 | test.describe('Webhooks API, deleting', { tag: '@webhooks' }, () => {
  432 |   test.use({ user: 'new' });
  433 | 
  434 |   test('Webhooks - DELETE /api/webhooks/{id} returns 202 and the subscription reads as not found', claims('WHK-WRITE-DELETE', 'api'), async ({ webhooksApi, webhookPartner }) => {
  435 |     const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  436 | 
  437 |     const status = await webhooksApi.deleteSubscriptionStatus(id);
  438 | 
  439 |     expect(status).toBe(202);
  440 |     expect(await webhooksApi.getSubscriptionStatus(id), 'reading the deleted subscription').toBe(404);
  441 |   });
  442 | 
  443 |   test('Webhooks - DELETE /api/webhooks/{id} returns 404 for a subscription already deleted', claims('WHK-VAL-DELETE-NOT-FOUND', 'api'), async ({ webhooksApi, webhookPartner }) => {
  444 |     const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  445 |     await webhooksApi.deleteSubscription(id);
  446 | 
  447 |     expect(await webhooksApi.deleteSubscriptionStatus(id)).toBe(404);
  448 |   });
  449 | });
  450 | 
```