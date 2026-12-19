import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's access-denied page at `/Account/AccessDenied`, on Identity's own origin. Anyone may
 * open it, and no eShop flow sends a user there, so it is reached by its address. Mapped in full:
 * a heading and one paragraph. `goto()` doesn't apply (the page lives on another origin); open it
 * with `openIdentityPage` (helpers/ui/login.ts).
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

  constructor(page: Page) {
    super(page);
    const main = page.getByRole('main');
    this.heading = main.getByRole('heading', { level: 1, name: AccessDeniedPage.TEXTS.heading, exact: true });
    this.message = main.getByText(AccessDeniedPage.TEXTS.message, { exact: true });
    this.readyIndicator = this.heading;
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("AccessDeniedPage.goto(): the page is on Identity's origin; open it with openIdentityPage (helpers/ui/login.ts)");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("AccessDeniedPage.gotoWithQuery(): the page is on Identity's origin; open it with openIdentityPage (helpers/ui/login.ts)");
  }
}
