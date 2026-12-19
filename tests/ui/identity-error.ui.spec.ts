import { claims, test } from '../../fixtures/test';
import { openIdentityPage } from '../../helpers/ui/login';

test.describe("Identity's error page", { tag: '@identity' }, () => {
  test('Identity error page - Opened by its address with no error behind it shows only Error and Sorry, there was an error', claims('IDN-UI-ERROR-PAGE-NO-ERROR', 'ui'), async ({ page, identityErrorPage }) => {
    await openIdentityPage(page, identityErrorPage);

    await identityErrorPage.verifyNoError();
  });
});
