import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

/**
 * Retrying and polling for actions that can fail for reasons outside the test's control, such as
 * work eShop finishes in the background.
 *
 * Prefer Playwright's own waiting first: web-first assertions, `expect.poll` and
 * `expect(...).toPass()`. Add a function here only for cases those can't express, such as
 * retrying an action (not an assertion) with a growing delay.
 */

/**
 * Checks that a value stays `expected` for the whole of `forMs`, reading it every `intervalMs`:
 * for a test whose outcome is that something does not happen, such as a second order appearing.
 * Fails on the first read that differs.
 *
 * The one allowed fixed wait (conventions §4). Only for asserting that something does not happen;
 * never to wait for something to happen. The caller says in a comment where `forMs` comes from:
 * how long eShop takes to produce the unwanted effect when it does, with a margin.
 */
export async function expectToStay<T>(
  read: () => Promise<T>,
  expected: T,
  options: { forMs: number; intervalMs?: number; message: string },
): Promise<void> {
  const { forMs, intervalMs = 500, message } = options;
  await test.step(`Check ${message} stays ${JSON.stringify(expected)} for ${forMs / 1000} s`, async () => {
    const end = Date.now() + forMs;
    for (;;) {
      const actual: unknown = await read();
      expect(actual, message).toEqual(expected);
      const left = end - Date.now();
      if (left <= 0) return;
      await sleep(Math.min(intervalMs, left));
    }
  });
}
