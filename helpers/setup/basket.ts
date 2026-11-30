import { expect, test } from '@playwright/test';
import type { CreatedCatalogItem } from '../api/catalog';
import { ItemPage } from '../../pages/item-page';

/**
 * Puts a product in the logged-in user's bag through its item page, as a shopper would: one
 * "Add to shopping bag" click per unit. eShop's Basket API is gRPC, which the suite can't call yet,
 * so the item page is the only way in. For a large quantity, add once and set the quantity on the
 * cart page instead.
 */
export async function addToBag(itemPage: ItemPage, item: CreatedCatalogItem, quantity = 1): Promise<void> {
  await test.step(`Add ${quantity} × ${item.name} to the bag`, async () => {
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    for (let count = 1; count <= quantity; count++) {
      await itemPage.addToBagButton.click();
      // Each add is a form post; wait for the notice to show the new count before the next one.
      await expect(itemPage.inBagNotice).toHaveText(`${count} ${ItemPage.TEXTS.inBag} ${ItemPage.TEXTS.shoppingBag}`);
    }
  });
}
