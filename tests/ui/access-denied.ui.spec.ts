import { claims, expect, test } from '../../fixtures/test';
import { openIdentityPage } from '../../helpers/ui/login';

test.describe("Identity's access-denied page", { tag: '@identity' }, () => {
  // verifyPageIsOpen() checks the 'Access Denied' heading: it is the page's ready indicator.
  test('Access denied - Page shows the Access Denied heading and says You do not have access to that resource', claims('IDN-UI-ACCESS-DENIED', 'ui'), async ({ page, accessDeniedPage }) => {
    await openIdentityPage(page, accessDeniedPage);

    await accessDeniedPage.verifyPageIsOpen();
    await expect(accessDeniedPage.message).toBeVisible();
  });
});
