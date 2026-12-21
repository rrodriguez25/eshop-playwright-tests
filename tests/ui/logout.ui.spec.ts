import { claims, expect, test } from '../../fixtures/test';
import { dropWebAppSession, openIdentityPage, verifyNoOneSignedIn } from '../../helpers/ui/login';

// Logging out ends the user's sign-in, so each test logs in a user of its own.
test.describe('Logging out', { tag: '@identity' }, () => {
  test.use({ user: 'new' });

  test('Logout - Log out from the account menu lands on the home page with Sign in in the header', claims('IDN-AUTH-LOGOUT', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.header.logOut();

    await homePage.verifyPageIsOpen();
    await expect(homePage.header.signInLink).toBeVisible();
    await expect(homePage.header.accountButton, 'Account menu after logging out').toBeHidden();
  });

  // Without the logout ending Identity's sign-in too, Identity would let the user straight back in (IDN-AUTH-SSO-SKIPS-FORM).
  test('Logout - Page that needs a login asks for the username and password again after logging out', claims('IDN-AUTH-LOGOUT-ENDS-IDENTITY', 'ui'), async ({ homePage, ordersPage, loginPage }) => {
    await homePage.goto();
    await homePage.header.logOut();

    await ordersPage.goto();

    await loginPage.verifyPageIsOpen();
  });

  // The web app's own session is dropped first, so the browser is signed in to Identity alone:
  // the login form showing afterwards can only mean the logout address ended Identity's sign-in.
  // The browser starts signed in to Identity because user: 'new' adds every cookie of the session
  // IdentityClient.logIn made, Identity's sign-in included (the `context` fixture in fixtures/test.ts).
  test("Logout - Opening Identity's logout address signs the user out of Identity without asking to confirm", claims('IDN-AUTH-IDENTITY-LOGOUT-NO-PROMPT', 'ui'), async ({ page, context, loggedOutPage }) => {
    await dropWebAppSession(context);

    await openIdentityPage(page, loggedOutPage);

    await loggedOutPage.verifyLoggedOut();
    await verifyNoOneSignedIn(page);
  });
});

test.describe("Identity's logout address without a user", { tag: '@identity' }, () => {
  test("Logout - Opening Identity's logout address with no one signed in shows You are now logged out", claims('IDN-UI-LOGGED-OUT-ANONYMOUS', 'ui'), async ({ page, loggedOutPage }) => {
    await openIdentityPage(page, loggedOutPage);

    await loggedOutPage.verifyLoggedOut();
  });
});
