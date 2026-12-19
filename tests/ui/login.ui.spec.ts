import { claims, expect, knownBug, test } from '../../fixtures/test';
import { enterWrongPasswords } from '../../helpers/api/identity';
import { staticCredentials, staticUser } from '../../helpers/setup/static-users';
import { uniqueName } from '../../helpers/setup/unique';
import { dropIdentitySignIn, dropWebAppSession, openLoginAddress, openLoginForm, signIn, waitForLoginAddressRedirect } from '../../helpers/ui/login';
import { watchAssetLoads } from '../../helpers/ui/page-assets';
import { LoginPage } from '../../pages/login-page';

/** A page on another site, asked for as the return address. `.invalid` never resolves, so no real site is reached. */
const OTHER_SITE_PAGE = 'https://other-site.invalid/phish';
/** The same page written without a scheme, which a browser still reads as the other site. */
const OTHER_SITE_PAGE_SCHEMELESS = '//other-site.invalid/phish';
/** An item from eShop's catalog seed, only opened, never changed. */
const SEEDED_ITEM_ID = 1;
/** Identity locks an account after this many wrong passwords in a row (ASP.NET Identity's default, eShop `src/Identity.API/Program.cs:14`). */
const LOCKOUT_LIMIT = 5;

test.describe('Logged-in header as alice', { tag: '@identity' }, () => {
  test.use({ user: 'alice' });

  test('Login - Account menu shows alice when logged in as alice', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await homePage.header.verifyLoggedInAs(staticUser('alice').username);
  });
});

test.describe('Logged-in header as bob', { tag: '@identity' }, () => {
  test.use({ user: 'bob' });

  test('Login - Account menu shows bob when logged in as bob', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await homePage.header.verifyLoggedInAs(staticUser('bob').username);
  });
});

test.describe('Logged-in header as a new user', { tag: '@identity' }, () => {
  test.use({ user: 'new' });

  test('Login - Account menu shows a new user when logged in as them', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage, loggedInUser }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await homePage.header.verifyLoggedInAs(loggedInUser.username);
  });
});

test.describe('Switching users', { tag: '@suite' }, () => {
  test('Login - logInAs switches the browser to a created user, then a static one', async ({ homePage, testData, logInAs }) => {
    const createdUser = await testData.users.create();

    await logInAs(createdUser);
    await homePage.goto();
    await homePage.header.verifyLoggedInAs(createdUser.username);

    await logInAs('bob');
    await homePage.goto();
    await homePage.header.verifyLoggedInAs(staticUser('bob').username);
  });
});

test.describe('Per-worker login', { tag: '@suite' }, () => {
  // A worker logs in several users with one client. If the first user's Identity cookie carried
  // over, the second login would skip Identity's form and fail at its first step.
  test('Login - One worker logs a second user in after the first', async ({ identity }) => {
    await identity.logIn(staticCredentials('alice'));

    await expect(identity.logIn(staticCredentials('bob'))).resolves.toBeDefined();
  });
});

test.describe('Identity login form', { tag: '@identity' }, () => {
  test('Login - Login form asks for a username and a password, with Remember me and a Login button', claims('IDN-UI-LOGIN-FORM', 'ui'), async ({ page, homePage }) => {
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await expect(loginPage.usernameInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.rememberMeCheckbox).toBeVisible();
    await expect(loginPage.logInButton).toBeVisible();
  });

  // The page stays open after it loads, so no later navigation can abort a request it made.
  test('Login - Login form loads every stylesheet and script it asks for', claims('IDN-UI-LOGIN-ASSETS-LOAD', 'ui'), async ({ page, homePage }) => {
    const assets = watchAssetLoads(page);

    await openLoginForm(page, homePage.URL_PATH);

    const loads = await assets.read();
    expect(loads, "Stylesheets and scripts the login form asked for on Identity's origin").not.toHaveLength(0);
    // Bug: Identity's layout asks for bootstrap and jquery files under /lib that answer 404.
    await knownBug('issue-2026-11-25-33827', async () => {
      expect(loads.filter(load => typeof load.outcome !== 'number' || load.outcome >= 400), 'Stylesheets and scripts that failed to load').toEqual([]);
    });
  });

  // The password is a real account's (every user shares it), so only the empty username stops the login.
  test('Login - Empty username is refused with The Username field is required.', claims('IDN-VAL-REQUIRED-FIELDS', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn({ username: '', password: user.password });

    await loginPage.verifyErrors([LoginPage.TEXTS.usernameRequired]);
    // No one is logged in: the web app still offers Sign in, and signing in asks for the username
    // and password again, which a browser signed in to Identity skips (IDN-AUTH-SSO-SKIPS-FORM).
    await homePage.goto();
    await signIn(page);
  });

  // The username is a real account's, so only the empty password stops the login. An empty field
  // never reaches the password check, so it doesn't count toward the account's lockout.
  test('Login - Empty password is refused with The Password field is required.', claims('IDN-VAL-REQUIRED-FIELDS', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn({ username: user.username, password: '' });

    await loginPage.verifyErrors([LoginPage.TEXTS.passwordRequired]);
    // No one is logged in: the web app still offers Sign in, and signing in asks for the username
    // and password again, which a browser signed in to Identity skips (IDN-AUTH-SSO-SKIPS-FORM).
    await homePage.goto();
    await signIn(page);
  });

  // An unknown username never counts toward a real account's lockout.
  test('Login - Unknown username is refused with Invalid username or password', claims('IDN-AUTH-UNKNOWN-USER', 'ui'), async ({ page, homePage }) => {
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn({ username: uniqueName('unknown-user'), password: 'Not-the-password1$' });

    await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  });

  // A user of its own: wrong passwords count toward Identity's lockout.
  test('Login - Wrong password for an existing account is refused with Invalid username or password', claims('IDN-AUTH-WRONG-PASSWORD', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn({ username: user.username, password: `${user.password}-wrong` });

    await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  });

  test('Login - Right username and password take the user back to the web app logged in as them', claims('IDN-AUTH-LOGIN-SUCCESS', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    await homePage.goto();
    const loginPage = await signIn(page);

    await loginPage.logIn(user);

    await homePage.verifyPageIsOpen();
    await homePage.header.verifyLoggedInAs(user.username);
  });

  // A user of its own: the account is locked for 5 minutes. The wrong passwords go over HTTP; only
  // the login with the right one is typed.
  test('Login - Locked account is refused with Invalid username or password even with the right password', claims('IDN-AUTH-LOCKOUT', 'ui'), async ({ page, homePage, identity, testData }) => {
    const user = await testData.users.create();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT);
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn(user);

    await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  });

  test('Login - Refused login shows the typed username again with the password box empty', claims('IDN-VAL-KEEPS-USERNAME', 'ui'), async ({ page, homePage }) => {
    const username = uniqueName('unknown-user');
    const loginPage = await openLoginForm(page, homePage.URL_PATH);

    await loginPage.logIn({ username, password: 'Not-the-password1$' });

    // The error only appears once Identity has answered, so the boxes below are its answer, not what was typed.
    await expect(loginPage.errorMessages).toHaveText([LoginPage.TEXTS.invalidCredentials]);
    await expect(loginPage.passwordInput, 'Password box after a refused login').toHaveValue('');
    await expect(loginPage.usernameInput, 'Username box after a refused login').toHaveValue(username);
  });

  test('Login - Signing in from an item page lands back on that item page', claims('IDN-ROUTE-RETURN-TO-PAGE', 'ui'), async ({ page, itemPage, testData }) => {
    const user = await testData.users.create();
    await itemPage.goto({ itemId: SEEDED_ITEM_ID });
    const loginPage = await signIn(page);

    await loginPage.logIn(user);

    await itemPage.verifyPageIsOpen({ itemId: SEEDED_ITEM_ID });
    await itemPage.header.verifyLoggedInAs(user.username);
  });

  test('Login - Return address on another site lands on the home page instead', claims('IDN-ROUTE-RETURN-EXTERNAL-HOME', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    const loginPage = await openLoginForm(page, OTHER_SITE_PAGE);

    await loginPage.logIn(user);

    await homePage.verifyPageIsOpen();
  });

  test('Login - Return address on another site without a scheme lands on the home page instead', claims('IDN-ROUTE-RETURN-SCHEMELESS-HOME', 'ui'), async ({ page, homePage, testData }) => {
    const user = await testData.users.create();
    const loginPage = await openLoginForm(page, OTHER_SITE_PAGE_SCHEMELESS);

    // Together, so the redirect is awaited whichever fails first. Outside the wrapper: a refused
    // login never reaches the web app's redirect, and fails here.
    const [target] = await Promise.all([waitForLoginAddressRedirect(page), loginPage.logIn(user)]);

    // Bug: the web app redirects to '//host/page' after login, leaving eShop.
    await knownBug('issue-2026-12-16-23513', async () => {
      expect(target.host, 'Where the web app sends the user after login').not.toBe(new URL(OTHER_SITE_PAGE).host);
      await homePage.verifyPageIsOpen();
    });
  });
});

test.describe('Opening the login address as alice', { tag: '@identity' }, () => {
  test.use({ user: 'alice' });

  test('Login - Logged-in user opening the login address goes straight to the page it names', claims('IDN-ROUTE-LOGGED-IN-SKIPS-FORM', 'ui'), async ({ page, context, ordersPage }) => {
    // Without Identity's sign-in, a login that went through Identity would stop at its form, so
    // landing on the page proves the web app let its own logged-in user through.
    await dropIdentitySignIn(context);

    await openLoginAddress(page, ordersPage.URL_PATH);

    await ordersPage.verifyPageIsOpen();
  });

  test('Login - Signing in again while still signed in to Identity skips the login form', claims('IDN-AUTH-SSO-SKIPS-FORM', 'ui'), async ({ context, homePage }) => {
    await dropWebAppSession(context);
    await homePage.goto();

    await homePage.header.signInLink.click();

    await homePage.verifyPageIsOpen();
    await homePage.header.verifyLoggedInAs(staticUser('alice').username);
  });
});

test.describe('Header without a user', { tag: '@identity' }, () => {
  test('Login - Header shows Sign in when no one is logged in', claims('IDN-UI-HEADER-SIGN-IN', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await expect(homePage.header.signInLink).toBeVisible();
  });
});
