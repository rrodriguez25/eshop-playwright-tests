import { claims, expect, test } from '../../fixtures/test';
import { staticCredentials, staticUser } from '../../helpers/setup/static-users';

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

test.describe('Header without a user', { tag: '@identity' }, () => {
  test('Login - Header shows Sign in when no one is logged in', claims('IDN-UI-HEADER-SIGN-IN', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await expect(homePage.header.signInLink).toBeVisible();
  });
});
