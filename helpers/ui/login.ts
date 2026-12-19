import { test, type BrowserContext, type Page } from '@playwright/test';
import type { BasePage } from '../../pages/base-page';
import { HeaderBar } from '../../pages/components/header-bar';
import { HomePage } from '../../pages/home-page';
import { LoginPage } from '../../pages/login-page';

/**
 * The web app's login address. It renders nothing of its own, so it has no page object: a
 * logged-out visitor is sent on to Identity's login form, and a logged-in one straight to
 * `returnUrl`. eShop: `src/WebApp/Components/Pages/User/LogIn.razor`.
 */
const WEB_APP_LOGIN_PATH = '/user/login';

/**
 * The web app's own login cookie, which ASP.NET splits into chunks (`.AspNetCore.Cookies`,
 * `…C1`, `…C2`). eShop: `src/WebApp/Extensions/Extensions.cs:68-71` (the default cookie scheme).
 */
const WEB_APP_SESSION_COOKIE = /^\.AspNetCore\.Cookies(C\d+)?$/;

/**
 * ASP.NET Identity's cookie, the part of Identity's sign-in that 'Remember me' makes persistent
 * (`PasswordSignInAsync`'s `isPersistent`, `src/Identity.API/Quickstart/Account/AccountController.cs:95`).
 */
const IDENTITY_APPLICATION_COOKIE = '.AspNetCore.Identity.Application';

/**
 * Identity's sign-in: ASP.NET Identity's cookie and IdentityServer's session id.
 * eShop: `src/Identity.API/Program.cs:14-18`.
 */
const IDENTITY_SIGN_IN_COOKIE = new RegExp(`^(${IDENTITY_APPLICATION_COOKIE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|idsrv\\.session)$`);

/** Opens the web app's login address with the page it names to return to. */
export async function openLoginAddress(page: Page, returnUrl: string): Promise<void> {
  await test.step(`Open the web app's login address returning to ${returnUrl}`, async () => {
    await page.goto(`${WEB_APP_LOGIN_PATH}?${new URLSearchParams({ returnUrl }).toString()}`);
  });
}

/**
 * Opens one of Identity's own pages by its address, as a user typing it would; the caller verifies
 * what it shows.
 * Identity is on another origin than the web app, which page objects can't know, so it is read
 * from where the web app's login address sends a visitor: the sign-in request to Identity
 * (`LogIn.razor` challenges with OpenID Connect). That request goes through the browser's own
 * context with redirects off, so nothing is followed and no sign-in completes. It only finds where
 * to navigate: it calls no eShop API, only reads the redirect's Location. Needs the browser
 * not logged in to the web app, which would send it straight back instead.
 */
export async function openIdentityPage(page: Page, identityPage: BasePage): Promise<void> {
  await test.step(`Open Identity's ${identityPage.URL_PATH} by its address`, async () => {
    const response = await page.request.get(`${WEB_APP_LOGIN_PATH}?${new URLSearchParams({ returnUrl: '/' }).toString()}`, { maxRedirects: 0 });
    const location = response.headers()['location'];
    const identity = location === undefined ? undefined : new URL(location, response.url());
    if (identity === undefined || identity.origin === new URL(response.url()).origin) {
      throw new Error(`openIdentityPage: GET ${WEB_APP_LOGIN_PATH} -> ${response.status()} ${location ?? '(no Location)'}, expected a redirect to Identity; is the browser still logged in to the web app?`);
    }
    await page.goto(new URL(identityPage.URL_PATH, identity.origin).toString());
  });
}

/**
 * Opens one of Identity's pages at `url`, from `identityApi.pageUrl(<page>.URL_PATH)`, as a user
 * typing its address would; the caller verifies what it shows. For a browser logged in to the web
 * app, where `openIdentityPage` can't read Identity's origin from the web app's login address.
 */
export async function openIdentityPageAt(page: Page, url: string): Promise<void> {
  await test.step(`Open Identity's ${new URL(url).pathname} by its address`, async () => {
    await page.goto(url);
  });
}

/**
 * Opens an app's sign-in request in the browser, as the app would send the user there: the address
 * of Identity's authorize endpoint, from `identityApi.signInRequestUrl()`. The caller verifies
 * where Identity takes the browser.
 */
export async function openSignInRequest(page: Page, signInRequestUrl: string): Promise<void> {
  const { searchParams } = new URL(signInRequestUrl);
  await test.step(`Open a sign-in request from ${searchParams.get('client_id')} returning to ${searchParams.get('redirect_uri')}`, async () => {
    await page.goto(signInRequestUrl);
  });
}

/** Opens the web app's login address while logged out and waits for Identity's login form. */
export async function openLoginForm(page: Page, returnUrl: string): Promise<LoginPage> {
  return test.step(`Open the login form returning to ${returnUrl}`, async () => {
    await openLoginAddress(page, returnUrl);
    const loginPage = new LoginPage(page);
    await loginPage.verifyPageIsOpen();
    return loginPage;
  });
}

/**
 * Waits for the web app's login address to send the browser on, and returns where it sent it (its
 * `Location`, resolved). Call it once Identity's login form is open, before logging in: the
 * address's earlier redirect to Identity is then already past, so this is the one after login.
 * The target isn't followed, so a target on another site is read even when it never loads.
 */
export async function waitForLoginAddressRedirect(page: Page): Promise<URL> {
  return test.step("Wait for the web app's login address to redirect after login", async () => {
    const response = await page.waitForResponse(candidate =>
      new URL(candidate.url()).pathname === WEB_APP_LOGIN_PATH && candidate.status() >= 300 && candidate.status() < 400);
    const location = await response.headerValue('location');
    if (location === null) {
      throw new Error(`${response.status()} from ${response.url()} has no Location header`);
    }
    return new URL(location, response.url());
  });
}

/** Clicks "Sign in" in the header of the web app page that is open, and waits for Identity's login form. */
export async function signIn(page: Page): Promise<LoginPage> {
  return test.step('Sign in from the header', async () => {
    await new HeaderBar(page).signInLink.click();
    const loginPage = new LoginPage(page);
    await loginPage.verifyPageIsOpen();
    return loginPage;
  });
}

/**
 * Checks no one is signed in, to the web app or to Identity: the web app's home page offers Sign
 * in, and signing in asks for the username and password, which a browser signed in to Identity
 * skips (IDN-AUTH-SSO-SKIPS-FORM). Leaves Identity's login form open.
 */
export async function verifyNoOneSignedIn(page: Page): Promise<void> {
  await test.step('Verify no one is signed in to the web app or Identity', async () => {
    await new HomePage(page).goto();
    await signIn(page);
  });
}

/**
 * Drops only the web app's login, as when its 60-minute session runs out: the browser stays
 * signed in to Identity. Both share the `localhost` cookie domain, so they are told apart by name.
 */
export async function dropWebAppSession(context: BrowserContext): Promise<void> {
  await test.step("Drop the web app's session, keeping Identity's sign-in", async () => {
    await context.clearCookies({ name: WEB_APP_SESSION_COOKIE });
  });
}

/**
 * Closes and reopens the browser, as far as eShop can tell: every cookie without an expiry (a
 * session cookie) is dropped and the cookies with one are kept. eShop keeps its logins only in
 * cookies, and the next page opened starts a new Blazor connection, so nothing else carries over.
 */
export async function restartBrowser(context: BrowserContext): Promise<void> {
  await test.step('Close and reopen the browser, keeping only cookies with an expiry', async () => {
    const cookies = await context.cookies();
    await context.clearCookies();
    await context.addCookies(cookies.filter(cookie => cookie.expires !== -1));
  });
}

/**
 * When the browser's sign-in to Identity expires, as Identity's sign-in cookie says: its expiry for
 * a persistent cookie, `'session'` for one that ends when the browser closes. Throws when the
 * browser holds no such cookie.
 */
export async function identitySignInExpiry(context: BrowserContext): Promise<Date | 'session'> {
  return test.step("Read when the browser's sign-in to Identity expires", async () => {
    const cookie = (await context.cookies()).find(candidate => candidate.name === IDENTITY_APPLICATION_COOKIE);
    if (cookie === undefined) throw new Error(`identitySignInExpiry: the browser holds no ${IDENTITY_APPLICATION_COOKIE} cookie; is it signed in to Identity?`);
    return cookie.expires === -1 ? 'session' : new Date(cookie.expires * 1000);
  });
}

/** Drops only the browser's sign-in to Identity: the web app's own session stays. */
export async function dropIdentitySignIn(context: BrowserContext): Promise<void> {
  await test.step("Drop Identity's sign-in, keeping the web app's session", async () => {
    await context.clearCookies({ name: IDENTITY_SIGN_IN_COOKIE });
  });
}
