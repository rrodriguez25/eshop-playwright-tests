import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's logged-out page, the answer to its logout address `/Account/Logout` on Identity's own
 * origin. With no logout prompt (eShop `AccountOptions.ShowLogoutPrompt` is false), opening the
 * address signs the user out of Identity and shows this page straight away. Mapped only as far as
 * the tests use it so far: the heading, which reads 'Logout' with 'You are now logged out' under it.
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

  /** `identityUrl` is Identity's origin, which `goto()` opens the page on: the page isn't on the web app's. */
  constructor(page: Page, private readonly identityUrl: string) {
    super(page);
    this.heading = page.getByRole('main').getByRole('heading', { level: 1, name: LoggedOutPage.TEXTS.heading });
    this.readyIndicator = this.heading;
  }

  /** Opens Identity's logout address, as a user typing it would. */
  override async goto(): Promise<Response | null> {
    return test.step(`Open LoggedOutPage at ${this.URL_PATH} on Identity`, () =>
      this.page.goto(new URL(this.URL_PATH, this.identityUrl).toString()));
  }

  /** Not available: no test opens Identity's logout address with a query yet. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error('LoggedOutPage.gotoWithQuery(): not mapped; open the logout address with goto()');
  }

  /** Checks the page says the user is now logged out. */
  async verifyLoggedOut(): Promise<void> {
    await test.step('Verify Identity says You are now logged out', async () => {
      await this.verifyPageIsOpen();
      await expect(this.heading).toHaveText(`${LoggedOutPage.TEXTS.heading} ${LoggedOutPage.TEXTS.loggedOut}`);
    });
  }
}
