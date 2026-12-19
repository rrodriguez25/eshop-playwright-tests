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
