import { test, type Locator, type Page, type Response } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's access-denied page at `/Account/AccessDenied`, on Identity's own origin. Anyone may
 * open it, and no eShop flow sends a user there, so it is reached by its address. Mapped in full:
 * a heading and one paragraph.
 * Source: eShop `src/Identity.API/Views/Account/AccessDenied.cshtml`, served by
 * `Quickstart/Account/AccountController.cs:196-200`.
 */
export class AccessDeniedPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Access Denied',
    message: 'You do not have access to that resource.',
  } as const;

  readonly URL_PATH = '/Account/AccessDenied';
  protected readonly readyIndicator: Locator;
  readonly heading: Locator;
  readonly message: Locator;

  /** `identityUrl` is Identity's origin, which `goto()` opens the page on: the page isn't on the web app's. */
  constructor(page: Page, private readonly identityUrl: string) {
    super(page);
    const main = page.getByRole('main');
    this.heading = main.getByRole('heading', { level: 1, name: AccessDeniedPage.TEXTS.heading, exact: true });
    this.message = main.getByText(AccessDeniedPage.TEXTS.message, { exact: true });
    this.readyIndicator = this.heading;
  }

  /** Opens the page by its address on Identity. */
  override async goto(): Promise<Response | null> {
    return test.step(`Open AccessDeniedPage at ${this.URL_PATH} on Identity`, () =>
      this.page.goto(new URL(this.URL_PATH, this.identityUrl).toString()));
  }

  /** Not available: the page reads no query. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error('AccessDeniedPage.gotoWithQuery(): the page reads no query; use goto()');
  }
}
