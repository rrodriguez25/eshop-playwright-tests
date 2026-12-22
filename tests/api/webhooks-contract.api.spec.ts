import { expect, knownBug, test } from '../../fixtures/test';

// WebhooksApiService validates every response against eShop's OpenAPI document. Its subscribe
// `…Status` and `…InvalidFields` methods accept the undocumented body of a known bug, so the
// behaviour tests can run; this test keeps the contract check on it.
test.describe('Webhooks API contract', { tag: ['@webhooks', '@api-contract'] }, () => {
  // eShop refuses the request before it stores anything, so a static user will do.
  test.use({ user: 'alice' });

  test('Webhooks - Refused POST /api/webhooks with invalid values returns the documented 400 body', async ({ webhooksApi }) => {
    // Known bug: the validation refusal's application/problem+json body isn't in the contract.
    await knownBug('issue-2026-12-21-11876', async () => {
      expect(await webhooksApi.createSubscriptionCheckedStatus({})).toBe(400);
    });
  });
});
