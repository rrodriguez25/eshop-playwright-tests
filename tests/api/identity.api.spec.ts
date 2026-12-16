import { claims, expect, test } from '../../fixtures/test';
import { enterWrongPasswords, webAppAccountName } from '../../helpers/api/identity';
import { uniqueName } from '../../helpers/setup/unique';

/** Identity locks an account after this many wrong passwords in a row (ASP.NET Identity's default, eShop `src/Identity.API/Program.cs:14`). */
const LOCKOUT_LIMIT = 5;

/** What the `identity` fixture's login throws when Identity answers 'Invalid username or password'. */
const CREDENTIALS_REFUSED = 'Identity rejected the username or password';

test.describe('Identity login', { tag: '@identity' }, () => {
  // An unknown username never counts toward a real account's lockout, so this is safe to repeat.
  test('Identity - Login rejects an unknown user at the credentials step', claims('IDN-AUTH-UNKNOWN-USER', 'api'), async ({ identity }) => {
    const username = uniqueName('unknown-user');

    await expect(identity.logIn({ username, password: 'Not-the-password1$' }))
      .rejects.toThrow(`Login as ${username} failed at submit credentials: Identity rejected the username or password`);
  });

  // A user of its own: wrong passwords count toward Identity's lockout. The client throws this
  // error only when Identity's answer carries 'Invalid username or password', the message an
  // unknown username gets too.
  test('Identity - Login rejects a wrong password for an existing account at the credentials step', claims('IDN-AUTH-WRONG-PASSWORD', 'api'), async ({ identity, testData }) => {
    const user = await testData.users.create();

    await expect(identity.logIn({ username: user.username, password: `${user.password}-wrong` }))
      .rejects.toThrow(`Login as ${user.username} failed at submit credentials: Identity rejected the username or password`);
  });

  test('Identity - Login with the right password signs the user in to the web app as them', claims('IDN-AUTH-LOGIN-SUCCESS', 'api'), async ({ identity, testData, playwright, baseURL }) => {
    const user = await testData.users.create();

    const session = await identity.logIn(user);

    expect(await webAppAccountName(playwright.request, baseURL, session), 'Account name the web app shows for the session').toBe(user.username);
  });

  // The web app shows the username Identity stored, not the one typed, so the lower-case name proves the same account.
  test('Identity - Login with the username in capitals signs in to the same account', claims('IDN-AUTH-USERNAME-CASE', 'api'), async ({ identity, testData, playwright, baseURL }) => {
    const user = await testData.users.create();

    const session = await identity.logIn({ username: user.username.toUpperCase(), password: user.password });

    expect(await webAppAccountName(playwright.request, baseURL, session), 'Account name the web app shows for the session').toBe(user.username);
  });
});

// Every test here locks or nearly locks an account, so each uses a user of its own.
test.describe('Identity lockout', { tag: '@identity' }, () => {
  test('Identity - Right password is refused after 5 wrong passwords in a row', claims('IDN-AUTH-LOCKOUT', 'api'), async ({ identity, testData }) => {
    const user = await testData.users.create();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT);

    const login = identity.logIn(user);

    await expect(login).rejects.toThrow(CREDENTIALS_REFUSED);
  });

  test('Identity - Right password still logs in after 4 wrong passwords in a row', claims('IDN-AUTH-LOCKOUT-BELOW-LIMIT', 'api'), async ({ identity, testData, playwright, baseURL }) => {
    const user = await testData.users.create();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT - 1);

    const session = await identity.logIn(user);

    expect(await webAppAccountName(playwright.request, baseURL, session), 'Account name the web app shows for the session').toBe(user.username);
  });

  test('Identity - Successful login clears earlier wrong passwords, so 4 before and 4 after it do not lock the account', claims('IDN-AUTH-LOCKOUT-RESET', 'api'), async ({ identity, testData, playwright, baseURL }) => {
    const user = await testData.users.create();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT - 1);
    await identity.logIn(user);
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT - 1);

    const session = await identity.logIn(user);

    expect(await webAppAccountName(playwright.request, baseURL, session), 'Account name the web app shows for the session').toBe(user.username);
  });

  test('Identity - Locked account logs in again with the right password once the 5-minute lockout has passed', claims('IDN-AUTH-LOCKOUT-EXPIRES', 'api'), async ({ identity, testData }) => {
    // The lockout lasts 5 minutes (ASP.NET Identity's DefaultLockoutTimeSpan, eShop
    // src/Identity.API/Program.cs:14); the poll allows a minute more, and the test a minute on top.
    const lockoutMs = 5 * 60_000;
    test.setTimeout(lockoutMs + 2 * 60_000);
    const user = await testData.users.create();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT);
    const lockedAt = Date.now();
    // Precondition: the account is locked, so the login below can only succeed once the lockout ends.
    // A locked account's attempts don't count as failures, so polling never extends the lockout.
    await expect(identity.logIn(user), 'Right password just after locking').rejects.toThrow(CREDENTIALS_REFUSED);

    await expect.poll(async () => identity.logIn(user).then(() => 'logged in', () => 'refused'), {
      message: 'Right password once the lockout has passed',
      timeout: lockoutMs + 60_000,
      intervals: [15_000],
    }).toBe('logged in');

    expect(Date.now() - lockedAt, 'Time from locking to the first login that worked').toBeGreaterThanOrEqual(lockoutMs - 15_000);
  });
});
