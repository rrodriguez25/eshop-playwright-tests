import { createHash, randomBytes } from 'node:crypto';
import { test, type APIRequest, type APIRequestContext } from '@playwright/test';
import type { IdentityApiService } from '../../api/identity-api-service';

type Credentials = { username: string; password: string };

/** Cookies and origins of a logged-in session, as `storageState` takes them. */
type SessionState = Awaited<ReturnType<APIRequestContext['storageState']>>;

/** Anything that logs a user in over HTTP and throws when Identity refuses, such as the `identity` fixture. */
type LogsIn = { logIn(credentials: Credentials): Promise<unknown> };

/**
 * What the `identity` fixture's error says when Identity's login form answered 'Invalid username
 * or password': the one answer that means Identity counted the attempt as a failed sign-in
 * (eShop `src/Identity.API/Quickstart/Account/AccountController.cs:95,130-131`).
 */
export const CREDENTIALS_REFUSED = 'Identity rejected the username or password';

/**
 * The signed-in user's name in the web app's account menu, which only renders for a logged-in
 * user. eShop: `src/WebApp/Components/Layout/UserMenu.razor:15`. Read from the server-rendered
 * HTML, so the class name is the only hook.
 */
const ACCOUNT_NAME = /<p\b[^>]*class="user-menu-name"[^>]*>([^<]*)<\/p>/i;

/** The account menu's button, rendered beside the name only for a logged-in user (`UserMenu.razor:11`). */
const ACCOUNT_BUTTON = /<button\b[^>]*aria-label="Account"/i;

/**
 * Posts `count` logins with a wrong password for `user`, one after another, so that each one counts
 * toward Identity's lockout (5 failures lock the account for 5 minutes). Use only for a user the
 * test owns, never a static one. Throws when an attempt logs in, or fails for any reason other than
 * Identity refusing the credentials, since that attempt would not have been counted.
 */
export async function enterWrongPasswords(identity: LogsIn, user: Credentials, count: number): Promise<void> {
  await test.step(`Enter ${count} wrong passwords for ${user.username}`, async () => {
    const wrong = { username: user.username, password: `${user.password}-wrong` };
    for (let attempt = 1; attempt <= count; attempt++) {
      const outcome = await identity.logIn(wrong).then(() => 'logged in', (error: unknown) => error);
      if (outcome === 'logged in') {
        throw new Error(`enterWrongPasswords: wrong password ${attempt} of ${count} logged ${user.username} in`);
      }
      if (!(outcome instanceof Error) || !outcome.message.includes(CREDENTIALS_REFUSED)) {
        throw new Error(`enterWrongPasswords: wrong password ${attempt} of ${count} for ${user.username} was not refused as a wrong password`, { cause: outcome });
      }
    }
  });
}

/**
 * Signs `identityApi`'s context in to Identity with the login form, as a user opening Identity
 * directly would: no sign-in request behind it, so Identity sends the browser to its own home
 * (`AccountController.cs:119-121`). Throws unless the login is accepted and Identity then counts
 * the context as signed in. Use for a user the test owns: their sign-in is what the test changes.
 */
export async function signInToIdentity(identityApi: IdentityApiService, user: Credentials): Promise<void> {
  await test.step(`Sign ${user.username} in to Identity over HTTP`, async () => {
    const form = await identityApi.openLoginForm();
    const outcome = await identityApi.submitLogin(form, user);
    if (outcome.status !== 302) {
      throw new Error(`signInToIdentity: POST /Account/Login as ${user.username} -> ${outcome.status}, expected 302 (errors: ${outcome.errors.join('; ') || 'none'})`);
    }
    if (!(await identityApi.isSignedIn())) {
      throw new Error(`signInToIdentity: Identity accepted ${user.username}'s login but doesn't count the context as signed in`);
    }
  });
}

/**
 * The scopes the mobile app asks for in these tests: its sign-in, profile, a refresh token and the
 * Ordering API (`src/Identity.API/Configuration/Config.cs:60-69`). The real app also asks for the
 * basket (`src/ClientApp/Services/Identity/IdentityService.cs:140`).
 */
const MOBILE_APP_SCOPES = 'openid profile offline_access orders';

/**
 * Signs `user` in to eShop's mobile app as the app does: Identity's login form, then the app's
 * sign-in request with a PKCE code challenge (the `maui` client requires one, `Config.cs:56`).
 * Identity answers with a sign-in code sent to the app's return address, and keeps that code as the
 * user's grant for the app, which its grants page lists until the code is used or expires
 * (5 minutes, IdentityServer's default). The real app would trade the code for tokens with the
 * client's secret, which the suite never copies, so the code stays unused. Identity keeps grants
 * in memory (`src/Identity.API/Program.cs:29-34` adds no store), so nothing reaches the database.
 * Throws unless Identity sends the code back to the app.
 */
export async function signInToMobileApp(identityApi: IdentityApiService, user: Credentials): Promise<void> {
  await test.step(`Sign ${user.username} in to the mobile app`, async () => {
    await signInToIdentity(identityApi, user);
    const verifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(verifier).digest('base64url');
    const request = { ...identityApi.signInRequest('mobileApp'), scope: MOBILE_APP_SCOPES, codeChallenge };
    const answer = await identityApi.sendSignInRequest(request);
    const returned = answer.redirectedOffIdentity === undefined ? undefined : new URL(answer.redirectedOffIdentity);
    if (returned === undefined || !returned.toString().startsWith(request.redirectUri) || !returned.searchParams.get('code')) {
      throw new Error(`signInToMobileApp: Identity answered ${user.username}'s mobile app sign-in with ${JSON.stringify(answer)}, expected a redirect to ${request.redirectUri} with a code`);
    }
  });
}

/**
 * Opens the web app's home page over HTTP with `session` and returns the name its account menu
 * shows, or `undefined` when the page renders no account menu (no one is logged in). The name comes
 * from the web app's own login cookie, so it says whose session it is. Throws when the page has
 * the account menu's button but no name where the regex expects it: the menu's markup changed.
 *
 * It lives in `helpers/api`, not `helpers/ui`, because it runs in the API project with no browser:
 * one HTTP GET with a session the `identity` fixture made over HTTP. A browser test checks the same
 * name with `HeaderBar.verifyLoggedInAs`, which finds it by role and text.
 */
export async function webAppAccountName(request: APIRequest, baseURL: string | undefined, session: SessionState): Promise<string | undefined> {
  return test.step("Read the web app's account name for the session", async () => {
    if (!baseURL) throw new Error("webAppAccountName: no baseURL; it is the web app's address from playwright.config.ts");
    const context = await request.newContext({ baseURL, ignoreHTTPSErrors: true, storageState: session });
    try {
      const response = await context.get('/');
      if (!response.ok()) {
        throw new Error(`GET ${baseURL}/ -> ${response.status()}`);
      }
      const html = await response.text();
      const name = ACCOUNT_NAME.exec(html)?.[1]?.trim();
      if (name === undefined && ACCOUNT_BUTTON.test(html)) {
        throw new Error("webAppAccountName: the web app's home page shows the account menu, but its user name wasn't found in the HTML (UserMenu.razor's markup may have changed)");
      }
      return name;
    } finally {
      await context.dispose();
    }
  });
}
