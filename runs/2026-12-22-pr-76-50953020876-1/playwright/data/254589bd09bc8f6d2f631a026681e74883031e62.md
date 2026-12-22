# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/webhooks.api.spec.ts >> Webhooks API, event validation >> Webhooks - POST /api/webhooks returns 400 naming the event for an event number eShop does not have
- Location: tests/api/webhooks.api.spec.ts:268:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 4
+ Received  + 2

  Object {
-   "invalidFields": Array [
-     "Event",
-   ],
-   "status": 400,
+   "invalidFields": Array [],
+   "status": 201,
  }
```

# Test source

```ts
  175 | 
  176 |       const status = await webhooksApi.createSubscriptionStatus(request);
  177 | 
  178 |       expect(status).toBe(400);
  179 |       expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  180 |       expect(webhookPartner.grantChecks(), 'refused before the partner was checked').toEqual([]);
  181 |     });
  182 |   }
  183 | 
  184 |   test('Webhooks - POST /api/webhooks returns 400 when the grant check answers 404 echoing the token', claims('WHK-VAL-GRANT-FAILS', 'api'), async ({ webhooksApi, webhookPartner }) => {
  185 |     webhookPartner.answerGrantChecks({ status: 404, echo: 'sent' });
  186 | 
  187 |     const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  188 | 
  189 |     expect(status).toBe(400);
  190 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  191 |     expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  192 |   });
  193 | 
  194 |   test('Webhooks - POST /api/webhooks with a token returns 400 when the grant check echoes no token', claims('WHK-VAL-GRANT-NO-ECHO', 'api'), async ({ webhooksApi, webhookPartner }) => {
  195 |     webhookPartner.answerGrantChecks({ status: 200, echo: 'none' });
  196 | 
  197 |     const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  198 | 
  199 |     expect(status).toBe(400);
  200 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  201 |     expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  202 |   });
  203 | 
  204 |   test('Webhooks - POST /api/webhooks returns 400 when the grant check echoes another token', claims('WHK-VAL-GRANT-WRONG-TOKEN', 'api'), async ({ webhooksApi, webhookPartner }) => {
  205 |     webhookPartner.answerGrantChecks({ status: 200, echo: { token: uniqueName('webhook-other-token') } });
  206 | 
  207 |     const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  208 | 
  209 |     expect(status).toBe(400);
  210 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  211 |     expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  212 |   });
  213 | 
  214 |   test('Webhooks - POST /api/webhooks returns 400 when the grant address can not be reached', claims('WHK-VAL-GRANT-UNREACHABLE', 'api'), async ({ webhooksApi }) => {
  215 |     // eShop waits for the name lookup of the unreachable host to fail; on Windows that took up to
  216 |     // 11s on top of the new user's setup, so the test gets three times the default timeout.
  217 |     test.slow();
  218 |     const request = unreachableSubscriptionRequest('OrderPaid', uniqueName('webhook-token'));
  219 | 
  220 |     const status = await webhooksApi.createSubscriptionStatus(request);
  221 | 
  222 |     expect(status).toBe(400);
  223 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  224 |   });
  225 | });
  226 | 
  227 | test.describe('Webhooks API, address validation', { tag: '@webhooks' }, () => {
  228 |   test.use({ user: 'new' });
  229 | 
  230 |   test('Webhooks - POST /api/webhooks returns 400 naming the partner address when it is not absolute', claims('WHK-VAL-URL', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  231 |     const request = { ...webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')), url: RELATIVE_ADDRESS };
  232 | 
  233 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  234 | 
  235 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.url] });
  236 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  237 |   });
  238 | 
  239 |   test('Webhooks - POST /api/webhooks returns 400 naming the grant address when it is not absolute', claims('WHK-VAL-GRANT-URL', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  240 |     const request = { ...webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')), grantUrl: RELATIVE_ADDRESS };
  241 | 
  242 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  243 | 
  244 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.grantUrl] });
  245 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  246 |   });
  247 | 
  248 |   test('Webhooks - POST /api/webhooks with an empty request returns 400 naming the partner address, grant address and event', claims('WHK-VAL-EMPTY-REQUEST', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi }) => {
  249 |     const result = await webhooksApi.createSubscriptionInvalidFields({});
  250 | 
  251 |     expect(result.status).toBe(400);
  252 |     expect(new Set(result.invalidFields)).toEqual(new Set([REQUEST_FIELD.url, REQUEST_FIELD.grantUrl, REQUEST_FIELD.event]));
  253 |   });
  254 | });
  255 | 
  256 | test.describe('Webhooks API, event validation', { tag: '@webhooks' }, () => {
  257 |   test.use({ user: 'new' });
  258 | 
  259 |   test('Webhooks - POST /api/webhooks returns 400 naming the event for an event name eShop does not have', claims('WHK-VAL-EVENT-UNKNOWN', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  260 |     const request = webhookPartner.subscriptionRequest('OrderDelivered', uniqueName('webhook-token'));
  261 | 
  262 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  263 | 
  264 |     expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
  265 |     expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  266 |   });
  267 | 
  268 |   test('Webhooks - POST /api/webhooks returns 400 naming the event for an event number eShop does not have', claims('WHK-VAL-EVENT-NUMBER', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
  269 |     const request = webhookPartner.subscriptionRequest(String(NO_SUCH_EVENT_NUMBER), uniqueName('webhook-token'));
  270 | 
  271 |     const result = await webhooksApi.createSubscriptionInvalidFields(request);
  272 | 
  273 |     // Known bug: an undefined event number passes validation and is subscribed.
  274 |     await knownBug('issue-2026-12-21-46607', async () => {
> 275 |       expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
      |                      ^ Error: expect(received).toEqual(expected) // deep equality
  276 |       expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  277 |     });
  278 |   });
  279 | });
  280 | 
  281 | test.describe('Webhooks, order-paid notifications', { tag: ['@webhooks', '@ordering'] }, () => {
  282 |   test.use({ user: 'new' });
  283 |   // eShop pays each order on its own, on a queue shared with every describe that lets orders run;
  284 |   // the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`. eShop posts the
  285 |   // notification as soon as Webhooks handles the paid event, within a second of the status changing.
  286 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  287 |   const NOTIFICATION_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  288 |   // eShop posts one event's notification to every subscription it selects at once
  289 |   // (`src/Webhooks.API/Services/WebhooksSender.cs:9-10`, Task.WhenAll), so a notification that
  290 |   // shouldn't arrive would come with the one that does. The window covers a local delivery with a
  291 |   // wide margin.
  292 |   const SAME_SEND_WINDOW_MS = 5_000;
  293 |   const poll = { timeout: NOTIFICATION_TIMEOUT, intervals: [1_000] };
  294 | 
  295 |   test('Webhooks - An order-paid subscriber receives OrderPaid with the order number, products and units', claims('WHK-FX-ORDER-PAID', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  296 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  297 | 
  298 |     const placed = await testData.orders.place();
  299 | 
  300 |     // eShop doesn't promise the order of the stock items, so both sides are sorted the same way.
  301 |     const sorted = (items: unknown) => (Array.isArray(items) ? [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : items);
  302 |     const stockItems = sorted(placed.lines.map(({ item, quantity }) => ({ ProductId: item.id, Units: quantity })));
  303 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(({ type, payload }) => ({ type, orderId: payload['OrderId'], stockItems: sorted(payload['OrderStockItems']) })), { ...poll, message: `one OrderPaid notification for order ${placed.orderNumber}, with exactly its products and units` })
  304 |       .toEqual([{ type: 'OrderPaid', orderId: placed.orderNumber, stockItems }]);
  305 |   });
  306 | 
  307 |   test("Webhooks - Each notification carries its own subscription's token", claims('WHK-FX-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  308 |     // Two subscriptions, so a token sent to the wrong one shows.
  309 |     const tokens = [uniqueName('webhook-first-token'), uniqueName('webhook-second-token')].sort();
  310 |     for (const token of tokens) await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));
  311 | 
  312 |     const placed = await testData.orders.place();
  313 | 
  314 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token).sort(), { ...poll, message: `the tokens on order ${placed.orderNumber}'s notifications, one per subscription` })
  315 |       .toEqual(tokens);
  316 |   });
  317 | 
  318 |   test('Webhooks - A notification for a subscription made without a token carries no token', claims('WHK-FX-NO-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  319 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid'));
  320 | 
  321 |     const placed = await testData.orders.place();
  322 | 
  323 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => ({ type: notification.type, token: notification.token })), { ...poll, message: `order ${placed.orderNumber}'s notification, with no token` })
  324 |       .toEqual([{ type: 'OrderPaid', token: undefined }]);
  325 |   });
  326 | 
  327 |   test("Webhooks - A subscriber is notified of another buyer's paid order", claims('WHK-FX-ANY-BUYER', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  328 |     const otherBuyer = await testData.users.create();
  329 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  330 | 
  331 |     const placed = await testData.orders.place({ buyer: otherBuyer });
  332 | 
  333 |     await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.type), { ...poll, message: `the OrderPaid notification for ${otherBuyer.username}'s order ${placed.orderNumber}` })
  334 |       .toEqual(['OrderPaid']);
  335 |   });
  336 | 
  337 |   test('Webhooks - An order-shipped subscription receives nothing when an order is paid', claims('WHK-FX-ONLY-ITS-EVENT', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  338 |     const shippedToken = uniqueName('webhook-shipped-token');
  339 |     const paidToken = uniqueName('webhook-paid-token');
  340 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', shippedToken));
  341 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', paidToken));
  342 | 
  343 |     const placed = await testData.orders.place();
  344 | 
  345 |     const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
  346 |     // Precondition: the order-paid subscription's notification has been sent.
  347 |     await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s OrderPaid notification` }).toContain(paidToken);
  348 |     await expectToStay(async () => tokensNotified().filter(token => token === shippedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the order-shipped subscription' });
  349 |   });
  350 | 
  351 |   test('Webhooks - A deleted subscription receives no more notifications', claims('WHK-FX-DELETED-STOPS', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
  352 |     const keptToken = uniqueName('webhook-kept-token');
  353 |     const deletedToken = uniqueName('webhook-deleted-token');
  354 |     await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', keptToken));
  355 |     const deletedId = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', deletedToken));
  356 |     await webhooksApi.deleteSubscription(deletedId);
  357 | 
  358 |     const placed = await testData.orders.place();
  359 | 
  360 |     const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
  361 |     // Precondition: the subscription that stayed has been sent the notification.
  362 |     await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s notification to the subscription that stayed` }).toContain(keptToken);
  363 |     await expectToStay(async () => tokensNotified().filter(token => token === deletedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the deleted subscription' });
  364 |   });
  365 | });
  366 | 
  367 | test.describe('Webhooks API, deleting', { tag: '@webhooks' }, () => {
  368 |   test.use({ user: 'new' });
  369 | 
  370 |   test('Webhooks - DELETE /api/webhooks/{id} returns 202 and the subscription reads as not found', claims('WHK-WRITE-DELETE', 'api'), async ({ webhooksApi, webhookPartner }) => {
  371 |     const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
  372 | 
  373 |     const status = await webhooksApi.deleteSubscriptionStatus(id);
  374 | 
  375 |     expect(status).toBe(202);
```