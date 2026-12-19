import { test, type BrowserContext, type Page } from '@playwright/test';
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
 * Identity's sign-in: ASP.NET Identity's cookie and IdentityServer's session id.
 * eShop: `src/Identity.API/Program.cs:14-18`.
 */
const IDENTITY_SIGN_IN_COOKIE = /^(\.AspNetCore\.Identity\.Application|idsrv\.session)$/;

/** Opens the web app's login address with the page it names to return to. */
export async function openLoginAddress(page: Page, returnUrl: string): Promise<void> {
  await test.step(`Open the web app's login address returning to ${returnUrl}`, async () => {
    await page.goto(`${WEB_APP_LOGIN_PATH}?${new URLSearchParams({ returnUrl }).toString()}`);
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

/** Drops only the browser's sign-in to Identity: the web app's own session stays. */
export async function dropIdentitySignIn(context: BrowserContext): Promise<void> {
  await test.step("Drop Identity's sign-in, keeping the web app's session", async () => {
    await context.clearCookies({ name: IDENTITY_SIGN_IN_COOKIE });
  });
}
