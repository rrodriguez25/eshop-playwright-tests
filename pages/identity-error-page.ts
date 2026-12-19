import { expect, test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's error page at `/home/error`, on Identity's own origin, where Identity sends the
 * browser when it refuses an app's sign-in request. Mapped only as far as the tests use it so far:
 * the 'Error' heading and the alert under it, which reads 'Sorry, there was an error', then
 * ': <error code>' and the error's description when there is an error behind the page.
 * `goto()` doesn't apply (the page lives on another origin); a refused sign-in request opens it,
 * or `openIdentityPage` (helpers/ui/login.ts) by its address.
 * Source: eShop `src/Identity.API/Views/Shared/Error.cshtml`, served by
 * `Quickstart/Home/HomeController.cs:39-57`.
 */
export class IdentityErrorPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Error',
    sorry: 'Sorry, there was an error',
    /** Errors Identity (Duende IdentityServer) names for a refused sign-in request: the code and its description. */
    errors: {
      unknownApp: { error: 'unauthorized_client', description: 'Unknown client or client not enabled' },
      unregisteredReturn: { error: 'invalid_request', description: 'Invalid redirect_uri' },
      scopeNotAllowed: { error: 'invalid_scope', description: 'Invalid scope' },
      codeChallengeRequired: { error: 'invalid_request', description: 'code challenge required' },
    },
  } as const;

  readonly URL_PATH = '/home/error';
  protected readonly readyIndicator: Locator;
  readonly heading: Locator;
  /** The alert: 'Sorry, there was an error', with the error code and description inside it when there is an error. */
  readonly message: Locator;
  /** Everything the page shows between Identity's header and footer. */
  readonly content: Locator;

  constructor(page: Page) {
    super(page);
    const main = page.getByRole('main');
    this.content = main;
    this.heading = main.getByRole('heading', { level: 1, name: IdentityErrorPage.TEXTS.heading, exact: true });
    this.message = main.getByText(IdentityErrorPage.TEXTS.sorry);
    this.readyIndicator = this.heading;
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("IdentityErrorPage.goto(): the page is on Identity's origin; a refused sign-in request (openSignInRequest) or openIdentityPage in helpers/ui/login.ts opens it");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("IdentityErrorPage.gotoWithQuery(): the page is on Identity's origin; a refused sign-in request (openSignInRequest) or openIdentityPage in helpers/ui/login.ts opens it");
  }

  /**
   * Checks the page is open with no error behind it: its content is the 'Error' heading and
   * 'Sorry, there was an error' alone, with no error code, description or Request Id.
   */
  async verifyNoError(): Promise<void> {
    await test.step("Verify Identity's error page shows no error details", async () => {
      await this.verifyPageIsOpen();
      await expect(this.content, "Identity's error page content").toHaveText(`${IdentityErrorPage.TEXTS.heading} ${IdentityErrorPage.TEXTS.sorry}`);
    });
  }

  /** Checks the page is open and its alert names exactly this error code and description. */
  async verifyError({ error, description }: { error: string; description: string }): Promise<void> {
    await test.step(`Verify Identity's error page shows ${error}: ${description}`, async () => {
      await this.verifyPageIsOpen();
      await expect(this.message, "Identity's error message").toHaveText(`${IdentityErrorPage.TEXTS.sorry} : ${error} ${description}`);
    });
  }
}
