import { claims, expect, test } from '../../fixtures/test';

test.describe("Identity's access-denied page", { tag: '@identity' }, () => {
  test('Access denied - Page says Access Denied and You do not have access to that resource.', claims('IDN-UI-ACCESS-DENIED', 'ui'), async ({ accessDeniedPage }) => {
    await accessDeniedPage.goto();

    await accessDeniedPage.verifyPageIsOpen();
    await expect(accessDeniedPage.heading).toBeVisible();
    await expect(accessDeniedPage.message).toBeVisible();
  });
});
