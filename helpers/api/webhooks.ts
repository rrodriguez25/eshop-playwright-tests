import { test } from '@playwright/test';
import type { WebhooksApiService } from '../../api/webhooks-api-service';

/**
 * Deletes every subscription of the user `webhooks` is called as, each one even when another
 * fails, then reports every failure. Only for a user the test owns: everything they subscribed is
 * the test's.
 */
export async function deleteAllSubscriptions(webhooks: WebhooksApiService, username: string): Promise<void> {
  await test.step(`Delete the webhook subscriptions of ${username}`, async () => {
    const subscriptions = await webhooks.getSubscriptions();
    const results = await Promise.allSettled(subscriptions.map(subscription => webhooks.deleteSubscription(Number(subscription.id))));
    const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
    if (errors.length > 0) throw new AggregateError(errors, `${username}: ${errors.length} webhook subscription(s) not deleted`);
  });
}
