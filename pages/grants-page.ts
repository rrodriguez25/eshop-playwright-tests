import { expect, test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';

/** Where an app's 'Revoke Access' form posts (`GrantsController.Revoke`); Identity then sends the browser back to this page. */
const REVOKE_PATH = '/Grants/Revoke';

/**
 * Identity's grants page at `/Grants`, on Identity's own origin, where a user signed in to Identity
 * sees the apps they gave access to and can revoke it. Mapped only as far as the tests use it so
 * far: the heading, the message shown when no app is listed, and an app's card (its name, the
 * 'Identity Grants' and 'API Grants' lists, the 'Revoke Access' button).
 * `goto()` doesn't apply (the page lives on another origin); open it with `openIdentityPageAt`
 * (helpers/ui/login.ts) and `identityApi.pageUrl(URL_PATH)`.
 * Source: eShop `src/Identity.API/Views/Grants/Index.cshtml`, served by
 * `Quickstart/Grants/GrantsController.cs`. `URL_PATH` is the case Identity redirects to after a
 * revoke (`RedirectToAction("Index")`); Identity matches paths in any case.
 */
export class GrantsPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Client Application Permissions',
    noApps: 'You have not given access to any applications',
    revokeAccess: 'Revoke Access',
    identityGrants: 'Identity Grants',
    apiGrants: 'API Grants',
    /**
     * eShop's mobile app as the page lists it after a sign-in asking for `openid profile
     * offline_access orders`: its client name (`src/Identity.API/Configuration/Config.cs:47`) and
     * the display names of those scopes: IdentityServer's own for `openid` and `profile`
     * (`Config.cs:30-37`), `Config.cs:22` for `orders`; offline access is listed under neither.
     */
    mobileApp: {
      name: 'eShop MAUI OpenId Client',
      identityGrants: ['Your user identifier', 'User profile'],
      apiGrants: ['Orders Service'],
    },
  } as const;

  readonly URL_PATH = '/Grants';
  protected readonly readyIndicator: Locator;
  /** Rendered only when no app is listed (`Index.cshtml:9-18`). */
  readonly noAppsMessage: Locator;
  /**
   * Every listed app's card. A card is a plain `<div class="card">` with no role or label
   * (`Index.cshtml:23`), so CSS scoped to the page's main content is the only hook.
   */
  readonly appCards: Locator;

  constructor(page: Page) {
    super(page);
    const main = page.getByRole('main');
    this.readyIndicator = main.getByRole('heading', { level: 1, name: GrantsPage.TEXTS.heading });
    this.noAppsMessage = main.getByText(GrantsPage.TEXTS.noApps);
    this.appCards = main.locator('.card');
  }

  /** One listed app's card, by the name in its title. */
  appCard(appName: string): Locator {
    return this.appCards.filter({ has: this.page.getByText(appName, { exact: true }) });
  }

  /** Not available: `goto()` opens paths on the web app's origin, and this page is on Identity's. */
  override async goto(): Promise<never> {
    throw new Error("GrantsPage.goto(): the page is on Identity's origin; open it with openIdentityPageAt (helpers/ui/login.ts)");
  }

  /** Not available, for the same reason as `goto()`. */
  override async gotoWithQuery(): Promise<never> {
    throw new Error("GrantsPage.gotoWithQuery(): the page is on Identity's origin; open it with openIdentityPageAt (helpers/ui/login.ts)");
  }

  /** Presses 'Revoke Access' on `appName`'s card and waits for Identity to show the grants page again. */
  async revokeAccess(appName: string): Promise<void> {
    await test.step(`Revoke ${appName}'s access`, async () => {
      const revoked = this.page.waitForResponse(response =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === REVOKE_PATH);
      await this.appCard(appName).getByRole('button', { name: GrantsPage.TEXTS.revokeAccess }).click();
      await revoked;
      await this.verifyPageIsOpen();
    });
  }

  /** Checks `appName` is the only app listed, with exactly these Identity and API grants. */
  async verifyOnlyAppListed(appName: string, grants: { identityGrants: readonly string[]; apiGrants: readonly string[] }): Promise<void> {
    await test.step(`Verify the only app listed is ${appName}`, async () => {
      await expect(this.appCards, 'Apps listed').toHaveCount(1);
      const card = this.appCard(appName);
      await expect(card.getByRole('button', { name: GrantsPage.TEXTS.revokeAccess })).toBeVisible();
      await expect(this.grantList(card, GrantsPage.TEXTS.identityGrants), 'Identity Grants').toHaveText([...grants.identityGrants]);
      await expect(this.grantList(card, GrantsPage.TEXTS.apiGrants), 'API Grants').toHaveText([...grants.apiGrants]);
    });
  }

  /** Checks the page lists no app and says so. */
  async verifyNoAppListed(): Promise<void> {
    await test.step('Verify no app is listed', async () => {
      await expect(this.noAppsMessage).toBeVisible();
      await expect(this.appCards, 'Apps listed').toHaveCount(0);
    });
  }

  /** The items of the list under `label` in `card`: the outer item holds the label, its own list the names. */
  private grantList(card: Locator, label: string): Locator {
    return card.getByRole('listitem').filter({ hasText: label }).getByRole('listitem');
  }
}
