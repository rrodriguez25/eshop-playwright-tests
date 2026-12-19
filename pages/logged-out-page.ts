import { expect, test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's logged-out page, the answer to its logout address `/Account/Logout` on Identity's own
 * origin. With no logout prompt (eShop `AccountOptions.ShowLogoutPrompt` is false), opening the
 * address signs the user out of Identity and shows this page straight away. Mapped only as far as
 * the tests use it so far: the heading, which reads 'Logout' with 'You are now logged out' under it.
 * `goto()` doesn't apply (the page lives on another origin); open it with `openIdentityPage`
 * (helpers/ui/login.ts).
 * Source: eShop `src/Identity.API/Views/Account/LoggedOut.cshtml`, served by
 * `Quickstart/Account/AccountController.cs:146-194`.
 */
export class LoggedOutPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Logout',
    loggedOut: 'You are now logged out',
  } as const;

  readonly URL_PATH = '/Account/Logout';
  protected readonly readyIndicator: Locator;
  /** The page's one heading: 'Logout', with 'You are now logged out' in a `<small>` inside it. */
  readonly heading: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('main').getByRole('heading', { level: 1, name: LoggedOutPage.TEXTS.heading });
    this.readyIndicator = this.heading;
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("LoggedOutPage.goto(): the page is on Identity's origin; open it with openIdentityPage (helpers/ui/login.ts)");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("LoggedOutPage.gotoWithQuery(): the page is on Identity's origin; open it with openIdentityPage (helpers/ui/login.ts)");
  }

  /** Checks the page says the user is now logged out. */
  async verifyLoggedOut(): Promise<void> {
    await test.step('Verify Identity says You are now logged out', async () => {
      await this.verifyPageIsOpen();
      await expect(this.heading).toHaveText(`${LoggedOutPage.TEXTS.heading} ${LoggedOutPage.TEXTS.loggedOut}`);
    });
  }
}
