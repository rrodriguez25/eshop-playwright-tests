import { expect, test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * Identity's login page at `/Account/Login`, on Identity's own origin (port 5243), where the web
 * app sends a logged-out visitor. Mapped only as far as the tests use it so far: the Username and
 * Password boxes, 'Remember me', the Login button and the error list a refused login shows above them.
 * `goto()` doesn't apply (the page lives on another origin); reach it through the web app.
 * Source: eShop `src/Identity.API/Views/Account/Login.cshtml`,
 * `src/Identity.API/Views/Shared/_ValidationSummary.cshtml`.
 */
export class LoginPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Login',
    username: 'Username',
    password: 'Password',
    rememberMe: 'Remember me',
    logIn: 'Login',
    /** Shown for an unknown username, a wrong password and a locked account alike (`AccountOptions.cs:15`). */
    invalidCredentials: 'Invalid username or password',
    /** ASP.NET's message for an empty `[Required]` field (`LoginInputModel.cs:9-12`). */
    usernameRequired: 'The Username field is required.',
    passwordRequired: 'The Password field is required.',
  } as const;

  readonly URL_PATH = '/Account/Login';
  protected readonly readyIndicator: Locator;
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  /** Rendered while Identity allows remembering a login (`AccountOptions.AllowRememberLogin`, true in eShop). */
  readonly rememberMeCheckbox: Locator;
  readonly logInButton: Locator;
  /** Rendered only after a refused login: one item per error, in the summary above the fields. */
  readonly errorMessages: Locator;

  constructor(page: Page) {
    super(page);
    const form = page.getByRole('region', { name: LoginPage.TEXTS.heading });
    this.usernameInput = form.getByRole('textbox', { name: LoginPage.TEXTS.username });
    this.passwordInput = form.getByRole('textbox', { name: LoginPage.TEXTS.password });
    this.rememberMeCheckbox = form.getByRole('checkbox', { name: LoginPage.TEXTS.rememberMe });
    this.logInButton = form.getByRole('button', { name: LoginPage.TEXTS.logIn });
    this.errorMessages = form.getByRole('listitem');
    this.readyIndicator = this.usernameInput;
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("LoginPage.goto(): the login page is on Identity's origin; reach it through the web app, such as opening /cart logged out");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("LoginPage.gotoWithQuery(): the login page is on Identity's origin; reach it through the web app");
  }

  /**
   * Types the username and password and submits the form. Where the browser lands depends on the
   * outcome (back in the web app, or this form again with an error), so the caller verifies it.
   */
  async logIn(credentials: { username: string; password: string }): Promise<void> {
    await test.step(`Log in as ${credentials.username}`, async () => {
      await this.usernameInput.fill(credentials.username);
      await this.passwordInput.fill(credentials.password);
      await this.logInButton.click();
    });
  }

  /** Checks the form is shown again with exactly these errors, in order. */
  async verifyErrors(messages: string[]): Promise<void> {
    await test.step(`Verify login errors: ${messages.join('; ')}`, async () => {
      await this.verifyPageIsOpen();
      await expect(this.errorMessages, 'Login form errors').toHaveText(messages);
    });
  }
}
