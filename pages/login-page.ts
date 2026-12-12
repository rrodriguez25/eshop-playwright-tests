import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's login page at `/Account/Login`, on Identity's own origin (port 5243), where the web
 * app sends a logged-out visitor. Mapped only as far as the tests use it so far: that it opened.
 * `goto()` doesn't apply (the page lives on another origin); reach it through the web app.
 * Source: eShop `src/Identity.API/Views/Account/Login.cshtml`.
 */
export class LoginPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    username: 'Username',
  } as const;

  readonly URL_PATH = '/Account/Login';
  protected readonly readyIndicator: Locator;

  constructor(page: Page) {
    super(page);
    this.readyIndicator = page.getByRole('textbox', { name: LoginPage.TEXTS.username });
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("LoginPage.goto(): the login page is on Identity's origin; reach it through the web app, such as opening /cart logged out");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("LoginPage.gotoWithQuery(): the login page is on Identity's origin; reach it through the web app");
  }
}
