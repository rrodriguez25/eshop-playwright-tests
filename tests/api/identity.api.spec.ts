import { claims, expect, test } from '../../fixtures/test';
import { CREDENTIALS_REFUSED, enterWrongPasswords, signInToIdentity, signInToMobileApp, webAppAccountName } from '../../helpers/api/identity';
import { identityUserLockoutEnd, setIdentityUserLockoutEnd } from '../../helpers/db/identity';
import { uniqueName } from '../../helpers/setup/unique';
import type { ListedGrant, SignInAnswer } from '../../api/identity-api-service';
import { GrantsPage } from '../../pages/grants-page';
import { IdentityErrorPage } from '../../pages/identity-error-page';
import { LoggedOutPage } from '../../pages/logged-out-page';
import { LoginPage } from '../../pages/login-page';

/** A page on another site, asked for as the return address. `.invalid` never resolves, so no real site is reached. */
const OTHER_SITE_PAGE = 'https://other-site.invalid/phish';

/** Identity locks an account after this many wrong passwords in a row (ASP.NET Identity's default, eShop `src/Identity.API/Program.cs:14`). */
const LOCKOUT_LIMIT = 5;
/** How long Identity keeps an account locked: ASP.NET Identity's DefaultLockoutTimeSpan, which eShop doesn't change (`src/Identity.API/Program.cs:14`). */
const LOCKOUT_DURATION_MS = 5 * 60_000;
/** eShop and the tests run on one machine; the tolerance covers rounding of stored timestamps. */
const CLOCK_TOLERANCE_MS = 1_000;
/** How long 'Remember me' keeps a user signed in to Identity: ASP.NET Identity's cookie default, which eShop doesn't change (`src/Identity.API/Program.cs:14`). */
const REMEMBER_ME_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
/** A cookie's expiry is written to the second, and the server stamps it while the login is under way. */
const COOKIE_EXPIRY_SLACK_MS = 5_000;

/** A return address on another site for a sign-in request. `.invalid` never resolves, so no real site is reached. */
const OTHER_SITE_SIGN_IN = 'https://other-site.invalid/signin-oidc';
/** A client id no app registered in Identity has (`src/Identity.API/Configuration/Config.cs:40-189`). */
const UNKNOWN_APP = 'unknown-app';

const { errors } = IdentityErrorPage.TEXTS;

/** Identity's error page, as `sendSignInRequest` reads it, showing `error` and its description. */
function errorPageAnswer({ error, description }: { error: string; description: string }): SignInAnswer {
  return { status: 200, heading: IdentityErrorPage.TEXTS.heading, error, errorDescription: description };
}

test.describe('Identity login', { tag: '@identity' }, () => {
  // An unknown username never counts toward a real account's lockout, so this is safe to repeat.
  test('Identity - Login rejects an unknown user at the credentials step', claims('IDN-AUTH-UNKNOWN-USER', 'api'), async ({ identity }) => {
    const username = uniqueName('unknown-user');

    await expect(identity.logIn({ username, password: 'Not-the-password1$' }))
      .rejects.toThrow(`Login as ${username} failed at submit credentials: ${CREDENTIALS_REFUSED}`);
  });

  // A user of its own: wrong passwords count toward Identity's lockout. The client throws this
  // error only when Identity's answer carries 'Invalid username or password', the message an
  // unknown username gets too.
  test('Identity - Login rejects a wrong password for an existing account at the credentials step', claims('IDN-AUTH-WRONG-PASSWORD', 'api'), async ({ identity, testData }) => {
    const user = await testData.users.create();

    await expect(identity.logIn({ username: user.username, password: `${user.password}-wrong` }))
      .rejects.toThrow(`Login as ${user.username} failed at submit credentials: ${CREDENTIALS_REFUSED}`);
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

// Each login posted here carries a real account's username or password, so a login refused for
// any other reason than the one under test would sign them in. None counts toward a lockout: an
// empty field or a missing token stops the login before the password is checked.
test.describe('Identity login form over HTTP', { tag: '@identity' }, () => {
  test('Identity - GET /Account/Login serves a form asking for a username and a password, with Remember me and a Login button', claims('IDN-UI-LOGIN-FORM', 'api'), async ({ identityApi }) => {
    const form = await identityApi.openLoginForm();

    expect(form.fields, 'Fields of the login form, by label').toEqual(expect.arrayContaining([
      { label: LoginPage.TEXTS.username, type: 'text' },
      { label: LoginPage.TEXTS.password, type: 'password' },
      { label: LoginPage.TEXTS.rememberMe, type: 'checkbox' },
    ]));
    expect(form.buttons, 'Buttons of the login form').toContain(LoginPage.TEXTS.logIn);
  });

  test('Identity - Login with an empty username is refused with The Username field is required. and signs no one in', claims('IDN-VAL-REQUIRED-FIELDS', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const form = await identityApi.openLoginForm();

    const outcome = await identityApi.submitLogin(form, { username: '', password: user.password });

    expect(outcome, "Identity's answer").toEqual({ status: 200, errors: [LoginPage.TEXTS.usernameRequired] });
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the login').toBe(false);
  });

  test('Identity - Login with an empty password is refused with The Password field is required. and signs no one in', claims('IDN-VAL-REQUIRED-FIELDS', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const form = await identityApi.openLoginForm();

    const outcome = await identityApi.submitLogin(form, { username: user.username, password: '' });

    expect(outcome, "Identity's answer").toEqual({ status: 200, errors: [LoginPage.TEXTS.passwordRequired] });
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the login').toBe(false);
  });

  test("Identity - Login posted without the login form's token is refused with 400 and signs no one in", claims('IDN-AUTHZ-LOGIN-NEEDS-FORM-TOKEN', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const form = await identityApi.openLoginForm();

    const outcome = await identityApi.submitLogin(form, { ...user, withoutAntiforgeryToken: true });

    expect(outcome.status, "Identity's status for a login without the form's token").toBe(400);
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the login').toBe(false);
  });

  // With no sign-in request behind it, Identity throws 'invalid return URL' on a return address
  // that isn't its own, after the password check (eShop AccountController.cs:114-127), which
  // answers 500. Expecting exactly 500 rules out an earlier refusal, such as the 400 of a missing
  // form token, that never reached the return-address check.
  test('Identity - Login carrying a return address on another site is refused and does not redirect there', claims('IDN-VAL-IDENTITY-RETURN-EXTERNAL', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const form = await identityApi.openLoginForm(OTHER_SITE_PAGE);

    const outcome = await identityApi.submitLogin(form, user);

    expect(outcome.location, 'Where Identity redirects after the login').toBeUndefined();
    expect(outcome.status, "Identity's status for the login").toBe(500);
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the login').toBe(false);
  });
});

// A user of its own: 'Remember me' changes how long their sign-in lasts.
test.describe('Identity Remember me over HTTP', { tag: '@identity' }, () => {
  // ASP.NET Core's cookie handler writes a persistent cookie's Expires from the sign-in ticket's
  // ExpiresUtc, so the cookie's expiry is the sign-in's lifetime; only that Expires is checked, as
  // waiting the 14 days out to see the sign-in end isn't possible.
  test('Identity - Login with Remember me ticked keeps the user signed in to Identity for 14 days', claims('IDN-AUTH-REMEMBER-ME-LIFETIME', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const form = await identityApi.openLoginForm();
    const loginStarted = Date.now();

    await identityApi.submitLogin(form, { ...user, rememberLogin: true });

    const loginEnded = Date.now();
    const expiry = await identityApi.signInCookieExpiry();
    const expiresAt = expiry === 'session' ? Number.NaN : expiry.getTime();
    expect(expiresAt, "Expiry of Identity's sign-in cookie, ms since the epoch (NaN: a session cookie)").toBeGreaterThanOrEqual(loginStarted + REMEMBER_ME_LIFETIME_MS - COOKIE_EXPIRY_SLACK_MS);
    expect(expiresAt, "Expiry of Identity's sign-in cookie, ms since the epoch (NaN: a session cookie)").toBeLessThanOrEqual(loginEnded + REMEMBER_ME_LIFETIME_MS + COOKIE_EXPIRY_SLACK_MS);
  });
});

// Each test signs a user of its own in to Identity in its own request context, so a logout ends
// no one else's sign-in.
test.describe('Identity logout over HTTP', { tag: '@identity' }, () => {
  /** The logged-out page's heading: 'Logout' with 'You are now logged out' under it. */
  const LOGGED_OUT_HEADING = `${LoggedOutPage.TEXTS.heading} ${LoggedOutPage.TEXTS.loggedOut}`;

  // The confirmation page eShop would show instead has the heading 'Logout' alone, and signs no one out.
  test('Identity - GET /Account/Logout signs a signed-in user out at once and answers You are now logged out', claims('IDN-AUTH-IDENTITY-LOGOUT-NO-PROMPT', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    await signInToIdentity(identityApi, user);

    const answer = await identityApi.openLogout();

    expect(answer, "Identity's answer to the logout address").toEqual({ status: 200, heading: LOGGED_OUT_HEADING });
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the logout').toBe(false);
  });

  test('Identity - GET /Account/Logout with no one signed in answers You are now logged out', claims('IDN-UI-LOGGED-OUT-ANONYMOUS', 'api'), async ({ identityApi }) => {
    const answer = await identityApi.openLogout();

    expect(answer, "Identity's answer to the logout address").toEqual({ status: 200, heading: LOGGED_OUT_HEADING });
  });

  // The form's token is bound to the signed-in user, so it is taken from a form opened after signing in.
  test('Identity - POST /Account/Logout with the form token signs the user out and answers You are now logged out', claims('IDN-AUTH-IDENTITY-LOGOUT-POST', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    await signInToIdentity(identityApi, user);
    const form = await identityApi.openLoginForm();

    const answer = await identityApi.submitLogout(form.antiforgeryToken);

    expect(answer, "Identity's answer to the posted logout").toEqual({ status: 200, heading: LOGGED_OUT_HEADING });
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the logout').toBe(false);
  });

  test('Identity - POST /Account/Logout without the form token is refused with 400 and the user stays signed in', claims('IDN-AUTHZ-LOGOUT-NEEDS-FORM-TOKEN', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    await signInToIdentity(identityApi, user);

    const answer = await identityApi.submitLogout();

    expect(answer.status, "Identity's status for a logout without a form token").toBe(400);
    expect(await identityApi.isSignedIn(), 'Signed in to Identity after the refused logout').toBe(true);
  });
});

test.describe('Identity sign-in requests over HTTP', { tag: '@identity' }, () => {
  test("Identity - GET /connect/authorize from the Ordering API's Swagger UI, for its return address and the orders scope, shows the login form", claims('IDN-AUTH-AUTHORIZE-REGISTERED-APP', 'api'), async ({ identityApi }) => {
    const request = identityApi.signInRequest('orderingSwaggerUi');

    const answer = await identityApi.sendSignInRequest(request);

    expect(answer, "Identity's answer to the sign-in request").toEqual({ status: 200, heading: LoginPage.TEXTS.heading });
  });

  test("Identity - GET /connect/authorize from an app Identity doesn't know shows the error page with unauthorized_client", claims('IDN-VAL-AUTHORIZE-UNKNOWN-APP', 'api'), async ({ identityApi }) => {
    const request = { ...identityApi.signInRequest('webApp'), clientId: UNKNOWN_APP };

    const answer = await identityApi.sendSignInRequest(request);

    expect(answer, "Identity's answer to the sign-in request").toEqual(errorPageAnswer(errors.unknownApp));
  });

  // Signed in to Identity first, so a request Identity accepted would be sent straight back to
  // the return address with a sign-in code, without stopping at the login form.
  test('Identity - GET /connect/authorize for the web app to an unregistered return address shows Invalid redirect_uri and never redirects there', claims('IDN-VAL-AUTHORIZE-UNREGISTERED-RETURN', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    await signInToIdentity(identityApi, user);
    const request = { ...identityApi.signInRequest('webApp'), redirectUri: OTHER_SITE_SIGN_IN };

    const answer = await identityApi.sendSignInRequest(request);

    expect(answer, "Identity's answer to the sign-in request (redirectedOffIdentity would name the address it sent the user to)").toEqual(errorPageAnswer(errors.unregisteredReturn));
  });

  test("Identity - GET /connect/authorize from the Ordering API's Swagger UI asking for the basket shows the error page with invalid_scope", claims('IDN-VAL-AUTHORIZE-SCOPE-NOT-ALLOWED', 'api'), async ({ identityApi }) => {
    const request = { ...identityApi.signInRequest('orderingSwaggerUi'), scope: 'basket' };

    const answer = await identityApi.sendSignInRequest(request);

    expect(answer, "Identity's answer to the sign-in request").toEqual(errorPageAnswer(errors.scopeNotAllowed));
  });

  test('Identity - GET /connect/authorize from the mobile app without a PKCE code challenge shows the error page with code challenge required', claims('IDN-VAL-AUTHORIZE-MOBILE-NEEDS-PKCE', 'api'), async ({ identityApi }) => {
    const request = identityApi.signInRequest('mobileApp');

    const answer = await identityApi.sendSignInRequest(request);

    expect(answer, "Identity's answer to the sign-in request").toEqual(errorPageAnswer(errors.codeChallengeRequired));
  });
});

test.describe('Identity error page over HTTP', { tag: '@identity' }, () => {
  /** The page's content with no error behind it: the heading, then the alert's sentence alone. */
  const NO_ERROR_CONTENT = `${IdentityErrorPage.TEXTS.heading} ${IdentityErrorPage.TEXTS.sorry}`;

  test('Identity - GET /home/error with no error id shows only Error and Sorry, there was an error', claims('IDN-UI-ERROR-PAGE-NO-ERROR', 'api'), async ({ identityApi }) => {
    const answer = await identityApi.openErrorPage();

    expect(answer, "Identity's error page").toEqual({ status: 200, content: NO_ERROR_CONTENT });
  });

  test('Identity - GET /home/error with an error id Identity never issued shows only Error and Sorry, there was an error', claims('IDN-UI-ERROR-PAGE-NO-ERROR', 'api'), async ({ identityApi }) => {
    const answer = await identityApi.openErrorPage(uniqueName('not-an-error-id'));

    expect(answer, "Identity's error page").toEqual({ status: 200, content: NO_ERROR_CONTENT });
  });
});

// OAuth answers a refused token request with 400 and the error code in a JSON body.
test.describe('Identity token requests over HTTP', { tag: '@identity' }, () => {
  test("Identity - POST /connect/token from an app Identity doesn't know is refused with invalid_client and issues no token", claims('IDN-VAL-TOKEN-UNPROVEN-APP', 'api'), async ({ identityApi }) => {
    const answer = await identityApi.requestToken({ clientId: UNKNOWN_APP, grantType: 'client_credentials' });

    expect(answer, "Identity's answer to the token request").toEqual({ status: 400, error: 'invalid_client', tokenIssued: false });
  });

  // The suite never copies an app's real secret, so only the wrong-secret side is tested here.
  test('Identity - POST /connect/token from the web app with a wrong secret is refused with invalid_client and issues no token', claims('IDN-VAL-TOKEN-UNPROVEN-APP', 'api'), async ({ identityApi }) => {
    const { clientId } = identityApi.signInRequest('webApp');

    const answer = await identityApi.requestToken({ clientId, clientSecret: uniqueName('wrong-secret'), grantType: 'client_credentials' });

    expect(answer, "Identity's answer to the token request").toEqual({ status: 400, error: 'invalid_client', tokenIssued: false });
  });

  // The Swagger UI has no secret to prove itself with: Identity lets it get tokens only through
  // the implicit flow, in the browser (eShop Config.cs:163), so a direct token request is refused
  // for its grant type, not for who it is.
  test("Identity - POST /connect/token from the Ordering API's Swagger UI is refused with unauthorized_client and issues no token", claims('IDN-VAL-TOKEN-BROWSER-ONLY-APP', 'api'), async ({ identityApi }) => {
    const { clientId } = identityApi.signInRequest('orderingSwaggerUi');

    const answer = await identityApi.requestToken({ clientId, grantType: 'client_credentials' });

    expect(answer, "Identity's answer to the token request").toEqual({ status: 400, error: 'unauthorized_client', tokenIssued: false });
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

  test('Identity - Locked account logs in again with the right password once the 5-minute lockout has passed', claims('IDN-AUTH-LOCKOUT-EXPIRES', 'api'), async ({ identity, testData, db, playwright, baseURL }) => {
    const user = await testData.users.create();
    const beforeLocking = Date.now();
    await enterWrongPasswords(identity, user, LOCKOUT_LIMIT);
    const afterLocking = Date.now();
    // Precondition: the account is locked, so the login below can only succeed once the lockout ends.
    await expect(identity.logIn(user), 'Right password while the account is locked').rejects.toThrow(CREDENTIALS_REFUSED);
    // Identity locks the account until LockoutEnd and checks it against its clock on each login, so
    // the test checks the lockout is set for 5 minutes, then moves its end into the past rather than
    // waiting for it.
    const lockoutEnd = await identityUserLockoutEnd(db.identity, user.id);
    expect(lockoutEnd?.getTime(), 'When the lockout ends: 5 minutes after the 5th wrong password')
      .toBeGreaterThanOrEqual(beforeLocking + LOCKOUT_DURATION_MS - CLOCK_TOLERANCE_MS);
    expect(lockoutEnd?.getTime(), 'When the lockout ends: no later than 5 minutes after the 5th wrong password').toBeLessThanOrEqual(afterLocking + LOCKOUT_DURATION_MS + CLOCK_TOLERANCE_MS);
    await setIdentityUserLockoutEnd(db.identity, user.id, new Date(Date.now() - CLOCK_TOLERANCE_MS));

    const session = await identity.logIn(user);

    expect(await webAppAccountName(playwright.request, baseURL, session), 'Account name the web app shows for the session').toBe(user.username);
  });
});

test.describe('Identity grants page sign-in over HTTP', { tag: '@identity' }, () => {
  // One flow, as the row states it: the redirect to the login form, then the login, opened with the
  // return address that redirect carried, lands on the grants page.
  test('Identity - GET /grants with no sign-in redirects to the login form, and logging in there lands on the grants page', claims('IDN-AUTHZ-GRANTS-NEEDS-LOGIN', 'api'), async ({ identityApi, testData }) => {
    const user = await testData.users.create();
    const redirect = await identityApi.requestGrants();
    expect(redirect, "Identity's answer to the grants page").toMatchObject({ status: 302, landsOn: 'login form' });
    const form = await identityApi.openLoginForm(redirect.returnUrl);

    const outcome = await identityApi.submitLogin(form, user);

    expect(outcome, "Identity's answer to the login").toMatchObject({ status: 302, landsOn: 'grants page' });
    await expect(identityApi.openGrants(), 'The grants page after the login').resolves.toMatchObject({ grants: [] });
  });
});

// Revoking changes a user's grants, so each test signs in users of its own. The mobile app's grant
// is the sign-in code Identity keeps for it (signInToMobileApp), listed for 5 minutes.
test.describe('Identity grants over HTTP', { tag: '@identity' }, () => {
  const { mobileApp } = GrantsPage.TEXTS;
  /** The mobile app as the grants page lists it, under the client id it signs in with (`identityApi.signInRequest('mobileApp').clientId`). */
  const mobileAppGrant = (clientId: string): ListedGrant =>
    ({ clientId, appName: mobileApp.name, identityGrants: [...mobileApp.identityGrants], apiGrants: [...mobileApp.apiGrants] });

  // identity.logIn() logs in to the web app as its browser does, through Identity; the session it
  // returns holds Identity's sign-in too, so the grants page opens with it.
  test('Identity - GET /grants for a user who only logged in to the web app lists no app and says You have not given access to any applications', claims('IDN-READ-GRANTS-EMPTY', 'api'), async ({ identity, identityApi, testData }) => {
    const user = await testData.users.create();
    const webAppBrowser = await identityApi.newSession(await identity.logIn(user));

    const grantsPage = await webAppBrowser.openGrants();

    expect(grantsPage.grants, 'Apps the grants page lists').toEqual([]);
    expect(grantsPage.noAppsMessage, 'Message the grants page shows').toBe(GrantsPage.TEXTS.noApps);
  });

  test('Identity - GET /grants after a sign-in to the mobile app lists eShop MAUI OpenId Client with its identity and API grants', claims('IDN-READ-GRANTS-LISTS-APP', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const user = await testData.users.create();
    await signInToMobileApp(identityApi, user);

    const grantsPage = await identityApi.openGrants();

    expect(grantsPage.grants, 'Apps the grants page lists').toEqual([mobileAppGrant(mobileAppId)]);
  });

  test('Identity - POST /Grants/Revoke for the mobile app returns to the grants page, which no longer lists it', claims('IDN-WRITE-GRANTS-REVOKE', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const user = await testData.users.create();
    await signInToMobileApp(identityApi, user);
    const { antiforgeryToken } = await identityApi.openGrants();

    const outcome = await identityApi.revokeAccess(mobileAppId, antiforgeryToken);

    expect(outcome, "Identity's answer to the revoke").toMatchObject({ status: 302, landsOn: 'grants page' });
    expect((await identityApi.openGrants()).grants, 'Apps the grants page lists after the revoke').toEqual([]);
  });

  test("Identity - POST /Grants/Revoke for the mobile app removes only the signed-in user's grant, not another user's", claims('IDN-WRITE-GRANTS-REVOKE-OWN-ONLY', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const [user, otherUser] = await Promise.all([testData.users.create(), testData.users.create()]);
    const otherUserSession = await identityApi.newSession();
    await signInToMobileApp(identityApi, user);
    await signInToMobileApp(otherUserSession, otherUser);
    const { antiforgeryToken } = await identityApi.openGrants();

    await identityApi.revokeAccess(mobileAppId, antiforgeryToken);

    expect((await identityApi.openGrants()).grants, "Apps the revoking user's grants page lists").toEqual([]);
    expect((await otherUserSession.openGrants()).grants, "Apps the other user's grants page lists").toEqual([mobileAppGrant(mobileAppId)]);
  });

  // The stale tab's form was read while the app was listed, then the app was revoked from a fresh read of the page.
  test('Identity - POST /Grants/Revoke for an app already revoked returns to the grants page without an error', claims('IDN-WRITE-GRANTS-REVOKE-ALREADY-GONE', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const user = await testData.users.create();
    await signInToMobileApp(identityApi, user);
    const staleTab = await identityApi.openGrants();
    await identityApi.revokeAccess(mobileAppId, (await identityApi.openGrants()).antiforgeryToken);
    // Precondition: the first revoke removed the app, so the revoke below finds it already gone.
    expect((await identityApi.openGrants()).grants, 'Apps the grants page lists after the first revoke').toEqual([]);

    const outcome = await identityApi.revokeAccess(mobileAppId, staleTab.antiforgeryToken);

    expect(outcome, "Identity's answer to the second revoke").toMatchObject({ status: 302, landsOn: 'grants page' });
    expect((await identityApi.openGrants()).grants, 'Apps the grants page lists after the second revoke').toEqual([]);
  });

  test("Identity - POST /Grants/Revoke without the grants page's form token is refused with 400 and the mobile app stays listed", claims('IDN-AUTHZ-GRANTS-REVOKE-NEEDS-FORM-TOKEN', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const user = await testData.users.create();
    await signInToMobileApp(identityApi, user);

    const outcome = await identityApi.revokeAccess(mobileAppId);

    expect(outcome.status, "Identity's answer to the revoke").toBe(400);
    expect((await identityApi.openGrants()).grants, 'Apps the grants page lists after the refused revoke').toEqual([mobileAppGrant(mobileAppId)]);
  });

  // The anonymous post carries a valid form token from Identity's login form, so only the missing sign-in can refuse it.
  test('Identity - POST /Grants/Revoke from someone not signed in to Identity is sent to the login form and revokes nothing', claims('IDN-AUTHZ-GRANTS-REVOKE-NEEDS-LOGIN', 'api'), async ({ identityApi, testData }) => {
    const mobileAppId = identityApi.signInRequest('mobileApp').clientId;
    const user = await testData.users.create();
    await signInToMobileApp(identityApi, user);
    const anonymous = await identityApi.newSession();
    const { antiforgeryToken } = await anonymous.openLoginForm();

    const outcome = await anonymous.revokeAccess(mobileAppId, antiforgeryToken);

    expect(outcome, "Identity's answer to the revoke").toMatchObject({ status: 302, landsOn: 'login form' });
    expect((await identityApi.openGrants()).grants, "Apps the user's grants page lists after the refused revoke").toEqual([mobileAppGrant(mobileAppId)]);
  });
});
