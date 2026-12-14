import { expect, knownBug, test } from '../../fixtures/test';

// The item route takes an int; no catalog item has the largest one.
const MISSING_ITEM_ID = 2147483647;

test.describe('Item page', { tag: '@catalog' }, () => {
  test('Catalog - Missing item shows a not-found message', async ({ itemPage }) => {
    // Known bug: eShop answers 404 with an empty body, so the not-found message never renders.
    // The navigation is inside the wrapper because the bug shows there too: a headed Chromium
    // (VS Code with "Show browser", --headed) rejects the empty 404 and goto throws, while a
    // headless one loads a blank page and the heading never appears.
    await knownBug('issue-2026-11-25-49350', async () => {
      await itemPage.goto({ itemId: MISSING_ITEM_ID });
      await expect(itemPage.notFoundHeading).toBeVisible();
    });
  });
});
