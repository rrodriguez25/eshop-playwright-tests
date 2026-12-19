import { claims, test } from '../../fixtures/test';
import { openSignInRequest } from '../../helpers/ui/login';
import { IdentityErrorPage } from '../../pages/identity-error-page';

/** A return address on another site. `.invalid` never resolves, so no real site is reached. */
const OTHER_SITE_SIGN_IN = 'https://other-site.invalid/signin-oidc';
/** A client id no app registered in Identity has (`src/Identity.API/Configuration/Config.cs:40-189`). */
const UNKNOWN_APP = 'unknown-app';

const { errors } = IdentityErrorPage.TEXTS;

test.describe('Refused sign-in requests', { tag: '@identity' }, () => {
  test("Sign-in request - From an app Identity doesn't know shows the error page with unauthorized_client", claims('IDN-VAL-AUTHORIZE-UNKNOWN-APP', 'ui'), async ({ page, identityApi, identityErrorPage }) => {
    const request = { ...identityApi.signInRequest('webApp'), clientId: UNKNOWN_APP };

    await openSignInRequest(page, identityApi.signInRequestUrl(request));

    await identityErrorPage.verifyError(errors.unknownApp);
  });

  test("Sign-in request - Ordering API's Swagger UI asking for the basket shows the error page with invalid_scope", claims('IDN-VAL-AUTHORIZE-SCOPE-NOT-ALLOWED', 'ui'), async ({ page, identityApi, identityErrorPage }) => {
    const request = { ...identityApi.signInRequest('orderingSwaggerUi'), scope: 'basket' };

    await openSignInRequest(page, identityApi.signInRequestUrl(request));

    await identityErrorPage.verifyError(errors.scopeNotAllowed);
  });

  test('Sign-in request - From the mobile app without a PKCE code challenge shows the error page with code challenge required', claims('IDN-VAL-AUTHORIZE-MOBILE-NEEDS-PKCE', 'ui'), async ({ page, identityApi, identityErrorPage }) => {
    const request = identityApi.signInRequest('mobileApp');

    await openSignInRequest(page, identityApi.signInRequestUrl(request));

    await identityErrorPage.verifyError(errors.codeChallengeRequired);
  });
});

// Signed in to Identity, so a request Identity accepted would go straight back to the return
// address with a sign-in code, without stopping at the login form.
test.describe('Refused sign-in requests while signed in', { tag: '@identity' }, () => {
  test.use({ user: 'new' });

  test("Sign-in request - For the web app returning to an address it hasn't registered shows the error page with Invalid redirect_uri and stays on Identity", claims('IDN-VAL-AUTHORIZE-UNREGISTERED-RETURN', 'ui'), async ({ page, identityApi, identityErrorPage }) => {
    const request = { ...identityApi.signInRequest('webApp'), redirectUri: OTHER_SITE_SIGN_IN };

    await openSignInRequest(page, identityApi.signInRequestUrl(request));

    await identityErrorPage.verifyError(errors.unregisteredReturn);
  });
});
