import { test } from '@playwright/test';
import type { CreatedCatalogItem } from '../api/catalog';
import type { ItemPage } from '../../pages/item-page';

/**
 * Sets up a test with a product in the logged-in user's bag: opens the product's page and adds
 * `quantity` of it. A stand-in until the suite can call eShop's Basket API (gRPC) and seed the bag
 * without a browser. Tests whose behaviour is adding to the bag use `ItemPage.addToBag()` directly.
 */
export async function addItemToBag(itemPage: ItemPage, item: CreatedCatalogItem, quantity = 1): Promise<void> {
  await test.step(`Add ${quantity} × ${item.name} to the bag`, async () => {
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag(quantity);
  });
}
