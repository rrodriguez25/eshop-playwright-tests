import { claims, expect, knownBug, test } from '../../fixtures/test';
import { uniqueName } from '../../helpers/setup/unique';
import { unreachableSubscriptionRequest } from '../../helpers/api/webhooks';
import { ORDER_STATUS } from '../../api/ordering-api-service';
import { ORDER_PIPELINE_TEST_TIMEOUT, ORDER_PIPELINE_TIMEOUT, waitForOrderStatus } from '../../helpers/api/ordering';
import { expectToStay } from '../../helpers/retry-helper';

/** A subscription id no subscription has: eShop's ids are ints counting up from 1. */
const NO_SUCH_SUBSCRIPTION = 2_147_483_647;

/** How eShop returns event types: their numbers in `src/Webhooks.API/Model/WebhookType.cs`. */
const WEBHOOK_TYPE = { CatalogItemPriceChange: 1, OrderShipped: 2, OrderPaid: 3 } as const;

/** An event number none of eShop's event types has (see `WEBHOOK_TYPE`). */
const NO_SUCH_EVENT_NUMBER = 99;

/**
 * The request fields as eShop names them when it refuses their values: the properties of
 * `src/Webhooks.API/Model/WebhookSubscriptionRequest.cs`.
 */
const REQUEST_FIELD = { url: 'Url', grantUrl: 'GrantUrl', event: 'Event' } as const;

/** An address with no scheme or host: a path only, so not a full absolute address. */
const RELATIVE_ADDRESS = '/hook';

/**
 * For tests that rely on `WebhooksApiService` accepting a validation refusal's undocumented body.
 * Shown in the report, so the tests to tighten are easy to find once the bug is fixed.
 */
const AWAITING_VALIDATION_BODY_FIX = {
  annotation: {
    type: 'pending-bug-fix',
    description: 'issue-2026-12-21-11876: once the contract lists the validation refusal eShop sends, ' +
      'remove UNDOCUMENTED_VALIDATION_REFUSAL from api/webhooks-api-service.ts',
  },
};

/** eShop and the tests run on one machine; the tolerance covers rounding of stored timestamps. */
const CLOCK_TOLERANCE_MS = 1_000;

test.describe('Webhooks API, no token', { tag: '@webhooks' }, () => {
  // A well-formed request, so a refusal can only come from the missing token. eShop refuses it
  // before reading the body, so these addresses are never called.
  const anySubscription = { url: 'http://localhost:9/hook', grantUrl: 'http://localhost:9/grant', event: 'OrderPaid', token: 'no-token-sent' };

  test('Webhooks - GET /api/webhooks returns 401 without a token', claims('WHK-AUTH-ANONYMOUS', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.anonymous().getSubscriptionsStatus()).toBe(401);
  });

  test('Webhooks - GET /api/webhooks/{id} returns 401 without a token', claims('WHK-AUTH-ANONYMOUS', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.anonymous().getSubscriptionStatus(1)).toBe(401);
  });

  test('Webhooks - POST /api/webhooks returns 401 without a token', claims('WHK-AUTH-ANONYMOUS', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.anonymous().createSubscriptionStatus(anySubscription)).toBe(401);
  });

  test('Webhooks - DELETE /api/webhooks/{id} returns 401 without a token', claims('WHK-AUTH-ANONYMOUS', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.anonymous().deleteSubscriptionStatus(1)).toBe(401);
  });
});

test.describe('Webhooks API, user with no subscriptions', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - GET /api/webhooks returns an empty list for a user with no subscriptions', claims('WHK-READ-LIST-EMPTY', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.getSubscriptions()).toEqual([]);
  });
});

test.describe('Webhooks API, a subscription that does not exist', { tag: '@webhooks' }, () => {
  test.use({ user: 'alice' });

  test('Webhooks - GET /api/webhooks/{id} returns 404 for a subscription that does not exist', claims('WHK-VAL-READ-NOT-FOUND', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.getSubscriptionStatus(NO_SUCH_SUBSCRIPTION)).toBe(404);
  });

  test('Webhooks - DELETE /api/webhooks/{id} returns 404 for a subscription that does not exist', claims('WHK-VAL-DELETE-NOT-FOUND', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.deleteSubscriptionStatus(NO_SUCH_SUBSCRIPTION)).toBe(404);
  });
});

test.describe('Webhooks API, subscribing', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - POST /api/webhooks creates a subscription the returned address reads back', claims('WHK-WRITE-SUBSCRIBE', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const request = webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token'));

    const id = await webhooksApi.createSubscription(request);

    expect(await webhooksApi.getSubscription(id)).toMatchObject({ id, destUrl: webhookPartner.hookUrl });
  });

  test('Webhooks - POST /api/webhooks checks the grant address with the subscription token', claims('WHK-WRITE-GRANT-TOKEN-SENT', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const token = uniqueName('webhook-token');

    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));

    expect(webhookPartner.grantChecks()).toEqual([expect.objectContaining({ method: 'OPTIONS', token })]);
  });

  test('Webhooks - POST /api/webhooks without a token subscribes when the grant check echoes no token', claims('WHK-WRITE-SUBSCRIBE-NO-TOKEN', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const request = webhookPartner.subscriptionRequest('OrderPaid');

    const id = await webhooksApi.createSubscription(request);

    expect(webhookPartner.grantChecks(), 'the partner was checked and echoed no token').toEqual([expect.objectContaining({ token: undefined })]);
    expect(await webhooksApi.getSubscription(id)).toMatchObject({ destUrl: webhookPartner.hookUrl, token: null });
  });

  test('Webhooks - POST /api/webhooks accepts the event name in lower case', claims('WHK-VAL-EVENT-CASE', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const request = webhookPartner.subscriptionRequest('orderpaid', uniqueName('webhook-token'));

    const id = await webhooksApi.createSubscription(request);

    expect((await webhooksApi.getSubscription(id)).type, 'the event type OrderPaid').toBe(WEBHOOK_TYPE.OrderPaid);
  });

  test('Webhooks - GET /api/webhooks/{id} returns the partner address, event type, token and date', claims('WHK-READ-SUBSCRIPTION', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const token = uniqueName('webhook-token');
    const before = Date.now();
    const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', token));
    const after = Date.now();

    const subscription = await webhooksApi.getSubscription(id);

    expect(subscription).toMatchObject({ id, destUrl: webhookPartner.hookUrl, type: WEBHOOK_TYPE.OrderShipped, token });
    expect(Date.parse(subscription.date ?? ''), `date ${subscription.date} is when it was made`).toBeGreaterThanOrEqual(before - CLOCK_TOLERANCE_MS);
    expect(Date.parse(subscription.date ?? ''), `date ${subscription.date} is when it was made`).toBeLessThanOrEqual(after + CLOCK_TOLERANCE_MS);
  });
});

test.describe('Webhooks API, two users subscribed', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - GET /api/webhooks lists only the caller\'s subscriptions, not another user\'s', claims('WHK-READ-LIST-OWN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const otherUser = await testData.users.create();
    const ownId = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-own-token')));
    const othersId = await webhooksApi.as(otherUser).createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-other-token')));

    const subscriptions = await webhooksApi.getSubscriptions();

    expect(subscriptions.map(subscription => Number(subscription.id)), `own ${ownId}, not the other user's ${othersId}`).toEqual([ownId]);
  });
});

test.describe('Webhooks API, another user\'s subscription', { tag: '@webhooks' }, () => {
  test.use({ user: 'alice' });

  test('Webhooks - GET /api/webhooks/{id} returns 404 for another user\'s subscription', claims('WHK-AUTHZ-READ-OTHER', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const owner = await testData.users.create();
    const id = await webhooksApi.as(owner).createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    const status = await webhooksApi.getSubscriptionStatus(id);

    expect(status).toBe(404);
  });

  test('Webhooks - DELETE /api/webhooks/{id} returns 404 for another user\'s subscription and keeps it', claims('WHK-AUTHZ-DELETE-OTHER', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const owner = await testData.users.create();
    const id = await webhooksApi.as(owner).createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    const status = await webhooksApi.deleteSubscriptionStatus(id);

    expect(status).toBe(404);
    expect(await webhooksApi.as(owner).getSubscription(id), 'the owner still reads the subscription').toMatchObject({ id, destUrl: webhookPartner.hookUrl });
  });
});

test.describe('Webhooks API, partner address check', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  for (const part of ['scheme', 'host', 'port'] as const) {
    test(`Webhooks - POST /api/webhooks returns 400 when the grant address is on another ${part} than the hook`, claims('WHK-VAL-GRANT-ORIGIN', 'api'), async ({ webhooksApi, webhookPartner }) => {
      const request = webhookPartner.subscriptionRequestWithHookOnOtherOrigin(part, 'OrderPaid', uniqueName('webhook-token'));

      const status = await webhooksApi.createSubscriptionStatus(request);

      expect(status).toBe(400);
      expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
      expect(webhookPartner.grantChecks(), 'refused before the partner was checked').toEqual([]);
    });
  }

  test('Webhooks - POST /api/webhooks returns 400 when the grant check answers 404 echoing the token', claims('WHK-VAL-GRANT-FAILS', 'api'), async ({ webhooksApi, webhookPartner }) => {
    webhookPartner.answerGrantChecks({ status: 404, echo: 'sent' });

    const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    expect(status).toBe(400);
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
    expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  });

  test('Webhooks - POST /api/webhooks with a token returns 400 when the grant check echoes no token', claims('WHK-VAL-GRANT-NO-ECHO', 'api'), async ({ webhooksApi, webhookPartner }) => {
    webhookPartner.answerGrantChecks({ status: 200, echo: 'none' });

    const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    expect(status).toBe(400);
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
    expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  });

  test('Webhooks - POST /api/webhooks returns 400 when the grant check echoes another token', claims('WHK-VAL-GRANT-WRONG-TOKEN', 'api'), async ({ webhooksApi, webhookPartner }) => {
    webhookPartner.answerGrantChecks({ status: 200, echo: { token: uniqueName('webhook-other-token') } });

    const status = await webhooksApi.createSubscriptionStatus(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    expect(status).toBe(400);
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
    expect(webhookPartner.grantChecks(), 'eShop checked the partner').toEqual([expect.objectContaining({ method: 'OPTIONS' })]);
  });

  test('Webhooks - POST /api/webhooks returns 400 when the grant address can not be reached', claims('WHK-VAL-GRANT-UNREACHABLE', 'api'), async ({ webhooksApi }) => {
    // eShop waits for the name lookup of the unreachable host to fail; on Windows that took up to
    // 11s on top of the new user's setup, so the test gets three times the default timeout.
    test.slow();
    const request = unreachableSubscriptionRequest('OrderPaid', uniqueName('webhook-token'));

    const status = await webhooksApi.createSubscriptionStatus(request);

    expect(status).toBe(400);
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  });
});

test.describe('Webhooks API, address validation', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - POST /api/webhooks returns 400 naming the partner address when it is not absolute', claims('WHK-VAL-URL', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
    const request = { ...webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')), url: RELATIVE_ADDRESS };

    const result = await webhooksApi.createSubscriptionInvalidFields(request);

    expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.url] });
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  });

  test('Webhooks - POST /api/webhooks returns 400 naming the grant address when it is not absolute', claims('WHK-VAL-GRANT-URL', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
    const request = { ...webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')), grantUrl: RELATIVE_ADDRESS };

    const result = await webhooksApi.createSubscriptionInvalidFields(request);

    expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.grantUrl] });
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  });

  test('Webhooks - POST /api/webhooks with an empty request returns 400 naming the partner address, grant address and event', claims('WHK-VAL-EMPTY-REQUEST', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi }) => {
    const result = await webhooksApi.createSubscriptionInvalidFields({});

    expect(result.status).toBe(400);
    expect(new Set(result.invalidFields)).toEqual(new Set([REQUEST_FIELD.url, REQUEST_FIELD.grantUrl, REQUEST_FIELD.event]));
  });
});

test.describe('Webhooks API, event validation', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - POST /api/webhooks returns 400 naming the event for an event name eShop does not have', claims('WHK-VAL-EVENT-UNKNOWN', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
    const request = webhookPartner.subscriptionRequest('OrderDelivered', uniqueName('webhook-token'));

    const result = await webhooksApi.createSubscriptionInvalidFields(request);

    expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
    expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
  });

  test('Webhooks - POST /api/webhooks returns 400 naming the event for an event number eShop does not have', claims('WHK-VAL-EVENT-NUMBER', 'api', AWAITING_VALIDATION_BODY_FIX), async ({ webhooksApi, webhookPartner }) => {
    const request = webhookPartner.subscriptionRequest(String(NO_SUCH_EVENT_NUMBER), uniqueName('webhook-token'));

    const result = await webhooksApi.createSubscriptionInvalidFields(request);

    // Known bug: an undefined event number passes validation and is subscribed.
    await knownBug('issue-2026-12-21-46607', async () => {
      expect(result).toEqual({ status: 400, invalidFields: [REQUEST_FIELD.event] });
      expect(await webhooksApi.getSubscriptions(), 'no subscription was created').toEqual([]);
    });
  });
});

/**
 * Waits for a notification about an order eShop moves on by itself. eShop pays each order on its
 * own, on a queue shared with every describe that lets orders run; the budget and what counts
 * toward it are in `ORDER_PIPELINE_TIMEOUT`. The wait can't end before the grace period (a minute)
 * and the 30 s checks for due orders, so it checks every 5 s like the suite's other order-pipeline
 * waits, rather than once a second.
 */
const ORDER_NOTIFICATION_POLL = { timeout: ORDER_PIPELINE_TIMEOUT, intervals: [5_000] };

// The critical flow "A paid order notifies webhook subscribers": a partner subscribes with its
// token, a buyer's order goes through eShop's whole pipeline (grace period, stock check, payment),
// and the partner is told the order is paid, with the token that shows it comes from eShop. The
// order is placed through the Ordering API, the call the web app's checkout makes
// (`src/WebApp/Services/BasketState.cs:92-107`); the storefront checkout itself is "Buying, critical".
test.describe('Webhooks, order-paid notifications, critical', { tag: ['@webhooks', '@ordering', '@critical'] }, () => {
  test.use({ user: 'new' });
  test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });

  test('Webhooks - An order-paid subscriber receives OrderPaid with its token, the order number, products and units', claims('WHK-FX-ORDER-PAID', 'api'), async ({ webhooksApi, webhookPartner, orderingApi, testData }) => {
    const token = uniqueName('webhook-token');
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));

    const placed = await testData.orders.place();

    // eShop doesn't promise the order of the stock items, so both sides are sorted the same way.
    const sorted = (items: unknown) => (Array.isArray(items) ? [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : items);
    const stockItems = sorted(placed.lines.map(({ item, quantity }) => ({ ProductId: item.id, Units: quantity })));
    await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map((notification) => ({ type: notification.type, token: notification.token, orderId: notification.payload['OrderId'], stockItems: sorted(notification.payload['OrderStockItems']) })), { ...ORDER_NOTIFICATION_POLL, message: `one OrderPaid notification for order ${placed.orderNumber}, with its token and exactly its products and units` })
      .toEqual([{ type: 'OrderPaid', token, orderId: placed.orderNumber, stockItems }]);
    // Webhooks hears of the payment once Ordering has saved it, so what the partner was told is what Ordering records.
    expect((await orderingApi.getOrder(placed.orderNumber)).status, `order ${placed.orderNumber} in Ordering once the partner is notified`).toBe(ORDER_STATUS.paid);
  });
});

test.describe('Webhooks, order-paid notifications', { tag: ['@webhooks', '@ordering'] }, () => {
  test.use({ user: 'new' });
  test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  // eShop posts one event's notification to every subscription it selects at once
  // (`src/Webhooks.API/Services/WebhooksSender.cs:9-10`, Task.WhenAll), so a notification that
  // shouldn't arrive would come with the one that does. The window covers a local delivery with a
  // wide margin.
  const SAME_SEND_WINDOW_MS = 5_000;
  const poll = ORDER_NOTIFICATION_POLL;

  test("Webhooks - Each notification carries its own subscription's token", claims('WHK-FX-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    // Two subscriptions, so a token sent to the wrong one shows.
    const tokens = [uniqueName('webhook-first-token'), uniqueName('webhook-second-token')].sort();
    for (const token of tokens) await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', token));

    const placed = await testData.orders.place();

    await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token).sort(), { ...poll, message: `the tokens on order ${placed.orderNumber}'s notifications, one per subscription` })
      .toEqual(tokens);
  });

  test('Webhooks - A notification for a subscription made without a token carries no token', claims('WHK-FX-NO-TOKEN', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid'));

    const placed = await testData.orders.place();

    await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => ({ type: notification.type, token: notification.token })), { ...poll, message: `order ${placed.orderNumber}'s notification, with no token` })
      .toEqual([{ type: 'OrderPaid', token: undefined }]);
  });

  test("Webhooks - A subscriber is notified of another buyer's paid order", claims('WHK-FX-ANY-BUYER', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const otherBuyer = await testData.users.create();
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    const placed = await testData.orders.place({ buyer: otherBuyer });

    await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.type), { ...poll, message: `the OrderPaid notification for ${otherBuyer.username}'s order ${placed.orderNumber}` })
      .toEqual(['OrderPaid']);
  });

  test('Webhooks - An order-shipped subscription receives nothing when an order is paid', claims('WHK-FX-ONLY-ITS-EVENT', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const shippedToken = uniqueName('webhook-shipped-token');
    const paidToken = uniqueName('webhook-paid-token');
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', shippedToken));
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', paidToken));

    const placed = await testData.orders.place();

    const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
    // Precondition: the order-paid subscription's notification has been sent.
    await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s OrderPaid notification` }).toContain(paidToken);
    await expectToStay(async () => tokensNotified().filter(token => token === shippedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the order-shipped subscription' });
  });

  test('Webhooks - A deleted subscription receives no more notifications', claims('WHK-FX-DELETED-STOPS', 'api'), async ({ webhooksApi, webhookPartner, testData }) => {
    const keptToken = uniqueName('webhook-kept-token');
    const deletedToken = uniqueName('webhook-deleted-token');
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', keptToken));
    const deletedId = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', deletedToken));
    await webhooksApi.deleteSubscription(deletedId);

    const placed = await testData.orders.place();

    const tokensNotified = () => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(notification => notification.token);
    // Precondition: the subscription that stayed has been sent the notification.
    await expect.poll(tokensNotified, { ...poll, message: `order ${placed.orderNumber}'s notification to the subscription that stayed` }).toContain(keptToken);
    await expectToStay(async () => tokensNotified().filter(token => token === deletedToken), [], { forMs: SAME_SEND_WINDOW_MS, message: 'notifications to the deleted subscription' });
  });
});

test.describe('Webhooks, order-shipped notifications', { tag: ['@webhooks', '@ordering'] }, () => {
  test.use({ user: 'new' });
  // An order can be shipped only once paid, which eShop does on a queue shared with every describe
  // that lets orders run; the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`.
  test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  // Shipping publishes the event as the request saves it, and Webhooks posts the notification as
  // soon as it handles it: seen live within a second. The timeout covers a loaded local eShop.
  const SHIPPED_NOTIFICATION_TIMEOUT = 30_000;

  test('Webhooks - An order-shipped subscriber receives OrderShipped with the order number, status Shipped and buyer name', claims('WHK-FX-ORDER-SHIPPED', 'api'), async ({ webhooksApi, webhookPartner, orderingApi, testData, loggedInUser }) => {
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderShipped', uniqueName('webhook-token')));
    const placed = await testData.orders.place();
    await waitForOrderStatus(orderingApi, placed.orderNumber, ORDER_STATUS.paid, ORDER_PIPELINE_TIMEOUT);

    await orderingApi.shipOrder(placed.orderNumber);

    // The buyer's name is the one the order was placed with: Ordering stores it with the buyer.
    await expect.poll(() => webhookPartner.notificationsAboutOrder(placed.orderNumber).map(({ type, payload }) => ({ type, orderId: payload['OrderId'], status: payload['OrderStatus'], buyerName: payload['BuyerName'] })), { timeout: SHIPPED_NOTIFICATION_TIMEOUT, intervals: [1_000], message: `one OrderShipped notification for order ${placed.orderNumber}` })
      .toEqual([{ type: 'OrderShipped', orderId: placed.orderNumber, status: ORDER_STATUS.shipped, buyerName: loggedInUser.username }]);
  });
});

test.describe('Webhooks, price-change notifications', { tag: ['@webhooks', '@catalog'] }, () => {
  test.use({ user: 'new' });
  // The Catalog API publishes the price change as the update request saves it
  // (`src/Catalog.API/Apis/CatalogApi.cs:396-405`), and Webhooks posts a notification as soon as it
  // handles an event: seen live within a second for order-shipped. The timeout covers a loaded
  // local eShop and keeps the test inside the default test timeout.
  const PRICE_CHANGE_NOTIFICATION_TIMEOUT = 15_000;

  test('Webhooks - A price-change subscriber receives CatalogItemPriceChange with the item and its new price', claims('WHK-FX-PRICE-CHANGE', 'api'), async ({ webhooksApi, webhookPartner, catalogApi, testData }) => {
    await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('CatalogItemPriceChange', uniqueName('webhook-token')));
    const item = await testData.catalogItems.create({ price: 23.4 });
    const newPrice = 27.9;

    await catalogApi.updateItem(item.id, { price: newPrice });

    // Known bug: Webhooks handles the price-change event without notifying anyone.
    await knownBug('issue-2026-12-21-39963', async () => {
      await expect.poll(() => webhookPartner.notificationsAboutCatalogItem(item.id).map(({ type, payload }) => ({ type, productId: payload['ProductId'], newPrice: payload['NewPrice'] })), { timeout: PRICE_CHANGE_NOTIFICATION_TIMEOUT, intervals: [1_000], message: `one CatalogItemPriceChange notification for catalog item ${item.id}` })
        .toEqual([{ type: 'CatalogItemPriceChange', productId: item.id, newPrice }]);
    });
  });
});

test.describe('Webhooks API, deleting', { tag: '@webhooks' }, () => {
  test.use({ user: 'new' });

  test('Webhooks - DELETE /api/webhooks/{id} returns 202 and the subscription reads as not found', claims('WHK-WRITE-DELETE', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));

    const status = await webhooksApi.deleteSubscriptionStatus(id);

    expect(status).toBe(202);
    expect(await webhooksApi.getSubscriptionStatus(id), 'reading the deleted subscription').toBe(404);
  });

  test('Webhooks - DELETE /api/webhooks/{id} returns 404 for a subscription already deleted', claims('WHK-VAL-DELETE-NOT-FOUND', 'api'), async ({ webhooksApi, webhookPartner }) => {
    const id = await webhooksApi.createSubscription(webhookPartner.subscriptionRequest('OrderPaid', uniqueName('webhook-token')));
    await webhooksApi.deleteSubscription(id);

    expect(await webhooksApi.deleteSubscriptionStatus(id)).toBe(404);
  });
});
