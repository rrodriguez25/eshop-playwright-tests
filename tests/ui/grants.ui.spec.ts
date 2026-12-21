import { claims, test } from '../../fixtures/test';
import { signInToMobileApp } from '../../helpers/api/identity';
import { openIdentityPage, openIdentityPageAt } from '../../helpers/ui/login';
import { GrantsPage } from '../../pages/grants-page';

const { mobileApp } = GrantsPage.TEXTS;

// No one is logged in: the browser starts signed in to neither the web app nor Identity.
test.describe("Identity's grants page when not signed in", { tag: '@identity' }, () => {
  test("Grants - Opening Identity's grants page when not signed in to Identity shows the login form", claims('IDN-AUTHZ-GRANTS-NEEDS-LOGIN', 'ui'), async ({ page, grantsPage, loginPage }) => {
    await openIdentityPage(page, grantsPage);

    await loginPage.verifyPageIsOpen();
  });

  test("Grants - Logging in from the login form the grants page sent the browser to lands on Identity's grants page", claims('IDN-AUTHZ-GRANTS-NEEDS-LOGIN', 'ui'), async ({ page, grantsPage, loginPage, testData }) => {
    const user = await testData.users.create();
    await openIdentityPage(page, grantsPage);

    await loginPage.logIn(user);

    await grantsPage.verifyPageIsOpen();
  });
});

// Revoking changes the user's grants, so each test has a user of its own. user: 'new' logs the
// browser in to the web app and to Identity; the mobile app's sign-in is made for the same user
// over HTTP, as from another device.
test.describe("Identity's grants page", { tag: '@identity' }, () => {
  test.use({ user: 'new' });

  test("Grants - A user who only logged in to the web app sees You have not given access to any applications on Identity's grants page", claims('IDN-READ-GRANTS-EMPTY', 'ui'), async ({ page, identityApi, grantsPage }) => {
    await openIdentityPageAt(page, identityApi.pageUrl(grantsPage.URL_PATH));

    await grantsPage.verifyPageIsOpen();
    await grantsPage.verifyNoAppListed();
  });

  test("Grants - After a sign-in to the mobile app, Identity's grants page lists eShop MAUI OpenId Client with its identity and API grants", claims('IDN-READ-GRANTS-LISTS-APP', 'ui'), async ({ page, identityApi, grantsPage, loggedInUser }) => {
    await signInToMobileApp(identityApi, loggedInUser);

    await openIdentityPageAt(page, identityApi.pageUrl(grantsPage.URL_PATH));

    await grantsPage.verifyPageIsOpen();
    await grantsPage.verifyOnlyAppListed(mobileApp.name, mobileApp);
  });

  test("Grants - Revoke Access on the mobile app removes it from Identity's grants page", claims('IDN-WRITE-GRANTS-REVOKE', 'ui'), async ({ page, identityApi, grantsPage, loggedInUser }) => {
    await signInToMobileApp(identityApi, loggedInUser);
    await openIdentityPageAt(page, identityApi.pageUrl(grantsPage.URL_PATH));

    await grantsPage.revokeAccess(mobileApp.name);

    await grantsPage.verifyNoAppListed();
  });

  // Reopening the grants page proves the Identity sign-in: a browser not signed in is sent to the login form.
  test('Grants - Revoking the mobile app keeps the user signed in to Identity and logged in to the web app', claims('IDN-WRITE-GRANTS-REVOKE-KEEPS-SIGN-IN', 'ui'), async ({ page, identityApi, grantsPage, homePage, loggedInUser }) => {
    await signInToMobileApp(identityApi, loggedInUser);
    await openIdentityPageAt(page, identityApi.pageUrl(grantsPage.URL_PATH));

    await grantsPage.revokeAccess(mobileApp.name);

    await openIdentityPageAt(page, identityApi.pageUrl(grantsPage.URL_PATH));
    await grantsPage.verifyPageIsOpen();
    await homePage.goto();
    await homePage.header.verifyLoggedInAs(loggedInUser.username);
  });
});
