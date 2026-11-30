import { claims, expect, test } from '../../fixtures/test';
import { addToBag } from '../../helpers/setup/basket';
import { HeaderBar } from '../../pages/components/header-bar';
import { ItemPage } from '../../pages/item-page';

// Every test asks for `testUser`, which logs the browser in as a user the test owns, so the bag
// starts empty and no other test sees it.
test.describe('Shopping bag', () => {
  test('an empty bag says so', claims('BSK-READ-EMPTY', 'ui'), async ({ cartPage, testUser: _ }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('adding a product puts it in the bag with quantity 1', claims('BSK-WRITE-ADD', 'ui'), async ({ itemPage, cartPage, catalogItem, testUser: _ }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });

    await itemPage.addToBagButton.click();
    await expect(itemPage.inBagNotice).toBeVisible();
    await cartPage.goto();

    await expect(cartPage.item(catalogItem.name)).toBeVisible();
    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('1');
  });

  test('the item page says how many of the product are in the bag', claims('BSK-WRITE-IN-BAG-NOTICE', 'ui'), async ({ itemPage, catalogItem, testUser: _ }) => {
    await addToBag(itemPage, catalogItem, 2);

    await expect(itemPage.inBagNotice).toHaveText(`2 ${ItemPage.TEXTS.inBag} ${ItemPage.TEXTS.shoppingBag}`);
  });

  test('the header names the bag and its total quantity', claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, cartPage, catalogItem, testUser: _ }) => {
    await addToBag(itemPage, catalogItem);
    await expect(itemPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 1 item`);
    await cartPage.goto();

    await cartPage.setQuantity(catalogItem.name, 3);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 3 items`);
  });

  test("a line shows the product's name and unit price", claims('BSK-READ-LINE', 'ui'), async ({ itemPage, cartPage, catalogItems, testUser: _ }) => {
    const item = await catalogItems.create({ price: 12.5 });
    await addToBag(itemPage, item);

    await cartPage.goto();

    await expect(cartPage.item(item.name)).toBeVisible();
    await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$12.50');
  });

  test("a line's total is its unit price times its quantity", claims('BSK-READ-LINE-TOTAL', 'ui'), async ({ itemPage, cartPage, catalogItems, testUser: _ }) => {
    const item = await catalogItems.create({ price: 12.5 });
    await addToBag(itemPage, item);
    await cartPage.goto();

    await cartPage.setQuantity(item.name, 3);

    await expect(cartPage.itemTotal(item.name)).toHaveText('$37.50');
  });

  test('the summary shows the total quantity across all lines', claims('BSK-READ-SUMMARY-QUANTITY', 'ui'), async ({ itemPage, cartPage, catalogItems, testUser: _ }) => {
    const first = await catalogItems.create();
    const second = await catalogItems.create();
    await addToBag(itemPage, first, 2);
    await addToBag(itemPage, second, 3);

    await cartPage.goto();

    await expect(cartPage.summaryQuantity).toHaveText('5');
  });

  test('the summary total is the sum of the line totals', claims('BSK-READ-SUMMARY-TOTAL', 'ui'), async ({ itemPage, cartPage, catalogItems, testUser: _ }) => {
    const first = await catalogItems.create({ price: 12.5 });
    const second = await catalogItems.create({ price: 7.25 });
    await addToBag(itemPage, first, 2);
    await addToBag(itemPage, second, 3);

    await cartPage.goto();

    // 2 × $12.50 + 3 × $7.25
    await expect(cartPage.summaryTotal).toHaveText('$46.75');
  });

  test("an empty bag's Start shopping link goes to the catalog", claims('BSK-ROUTE-START-SHOPPING', 'ui'), async ({ cartPage, homePage, testUser: _ }) => {
    await cartPage.goto();

    await cartPage.startShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });

  test('Check out goes to the checkout page', claims('BSK-ROUTE-CHECKOUT', 'ui'), async ({ itemPage, cartPage, checkoutPage, catalogItem, testUser: _ }) => {
    await addToBag(itemPage, catalogItem);
    await cartPage.goto();

    await cartPage.checkOutLink.click();

    await checkoutPage.verifyPageIsOpen();
  });

  test('Continue shopping goes back to the catalog', claims('BSK-ROUTE-CONTINUE', 'ui'), async ({ itemPage, cartPage, homePage, catalogItem, testUser: _ }) => {
    await addToBag(itemPage, catalogItem);
    await cartPage.goto();

    await cartPage.continueShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });
});
