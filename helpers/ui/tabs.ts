import { test } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';
import { HomePage } from '../../pages/home-page';

/**
 * Opens the catalog in a new tab of the same browser, which shares the first tab's cookies and
 * local storage but not its session storage, and returns its page object once it has loaded.
 */
export async function openCatalogInNewTab(context: BrowserContext): Promise<HomePage> {
  return test.step('Open the catalog in a new tab', async () => {
    const homePage = new HomePage(await context.newPage());
    await homePage.goto();
    await homePage.verifyPageIsOpen();
    return homePage;
  });
}
