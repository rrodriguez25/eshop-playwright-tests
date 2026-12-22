import { claims, expect, test } from '../../fixtures/test';

/** A subscription id no subscription has: eShop's ids are ints counting up from 1. */
const NO_SUCH_SUBSCRIPTION = 2_147_483_647;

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

test.describe('Webhooks API, reading', { tag: '@webhooks' }, () => {
  test.use({ user: 'alice' });

  test('Webhooks - GET /api/webhooks/{id} returns 404 for a subscription that does not exist', claims('WHK-VAL-READ-NOT-FOUND', 'api'), async ({ webhooksApi }) => {
    expect(await webhooksApi.getSubscriptionStatus(NO_SUCH_SUBSCRIPTION)).toBe(404);
  });
});
