import { claims, expect, knownBug, test } from '../../fixtures/test';
import { HeaderBar } from '../../pages/components/header-bar';
import { ItemPage } from '../../pages/item-page';

test.describe('Shopping bag', () => {
  // Each test is logged in as a user of its own, so the bag starts empty and no other test sees it.
  test.use({ user: 'new' });

  test('an empty bag says so', claims('BSK-READ-EMPTY', 'ui'), async ({ cartPage }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('adding a product puts it in the bag with quantity 1', claims('BSK-WRITE-ADD', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });

    await itemPage.addToBagButton.click();
    await expect(itemPage.inBagNotice).toBeVisible();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(catalogItem.name)).toBeVisible();
    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('1');
  });

  test('the item page says how many of the product are in the bag', claims('BSK-WRITE-IN-BAG-NOTICE', 'ui'), async ({ itemPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag(2);

    await expect(itemPage.inBagNotice).toHaveText(`2 ${ItemPage.TEXTS.inBag} ${ItemPage.TEXTS.shoppingBag}`);
  });

  test('the header names a bag of one item in the singular', claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();

    await expect(itemPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 1 item`);
  });

  test("the header names the bag's total quantity", claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(catalogItem.name, 3);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 3 items`);
  });

  test("a line shows the product's name and unit price", claims('BSK-READ-LINE', 'ui'), async ({ itemPage, cartPage, catalogItems }) => {
    const item = await catalogItems.create({ price: 12.5 });
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag();

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(item.name)).toBeVisible();
    await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$12.50');
  });

  test("a line's total is its unit price times its quantity", claims('BSK-READ-LINE-TOTAL', 'ui'), async ({ itemPage, cartPage, catalogItems }) => {
    const item = await catalogItems.create({ price: 12.5 });
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 3);

    await expect(cartPage.itemTotal(item.name)).toHaveText('$37.50');
  });

  test('the summary shows the total quantity across all lines', claims('BSK-READ-SUMMARY-QUANTITY', 'ui'), async ({ itemPage, cartPage, catalogItems }) => {
    const first = await catalogItems.create();
    const second = await catalogItems.create();
    await itemPage.goto({ itemId: first.id });
    await itemPage.verifyPageIsOpen({ itemId: first.id });
    await itemPage.addToBag(2);
    await itemPage.goto({ itemId: second.id });
    await itemPage.verifyPageIsOpen({ itemId: second.id });
    await itemPage.addToBag(3);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.summaryQuantity).toHaveText('5');
  });

  test('the summary total is the sum of the line totals', claims('BSK-READ-SUMMARY-TOTAL', 'ui'), async ({ itemPage, cartPage, catalogItems }) => {
    const first = await catalogItems.create({ price: 12.5 });
    const second = await catalogItems.create({ price: 7.25 });
    await itemPage.goto({ itemId: first.id });
    await itemPage.verifyPageIsOpen({ itemId: first.id });
    await itemPage.addToBag(2);
    await itemPage.goto({ itemId: second.id });
    await itemPage.verifyPageIsOpen({ itemId: second.id });
    await itemPage.addToBag(3);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    // 2 × $12.50 + 3 × $7.25
    await expect(cartPage.summaryTotal).toHaveText('$46.75');
  });

  test("an empty bag's Start shopping link goes to the catalog", claims('BSK-ROUTE-START-SHOPPING', 'ui'), async ({ cartPage, homePage }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.startShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });

  test('Check out goes to the checkout page', claims('BSK-ROUTE-CHECKOUT', 'ui'), async ({ itemPage, cartPage, checkoutPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.checkOutLink.click();

    await checkoutPage.verifyPageIsOpen();
  });

  test('Continue shopping goes back to the catalog', claims('BSK-ROUTE-CONTINUE', 'ui'), async ({ itemPage, cartPage, homePage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.continueShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });

  test('adding a product already in the bag raises its quantity instead of adding a line', claims('BSK-WRITE-ADD-AGAIN', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag(2);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.itemRows).toHaveCount(1);
    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('2');
  });

  test("the increase button raises a line's quantity by 1", claims('BSK-WRITE-INCREASE', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.increaseQuantityButton(catalogItem.name).click();

    // The box shows the posted value; the summary is read back from the bag.
    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('2');
    await expect(cartPage.summaryQuantity).toHaveText('2');
  });

  test("the decrease button lowers a line's quantity by 1", claims('BSK-WRITE-DECREASE', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag(2);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.decreaseQuantityButton(catalogItem.name).click();

    // The box shows the posted value; the summary is read back from the bag.
    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('1');
    await expect(cartPage.summaryQuantity).toHaveText('1');
  });

  test('the decrease button is disabled at quantity 1', claims('BSK-VAL-DECREASE-AT-ONE', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.decreaseQuantityButton(catalogItem.name)).toBeDisabled();
  });

  test('a typed quantity is kept for the line', claims('BSK-WRITE-TYPED-QUANTITY', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(catalogItem.name, 4);
    await expect(cartPage.summaryQuantity).toHaveText('4');
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.quantityInput(catalogItem.name)).toHaveValue('4');
  });

  // `e` is what a user can type into a number box that isn't a number: the box is then empty.
  for (const typed of ['0', '-3', 'e']) {
    test(`a typed quantity of "${typed}" becomes 1`, claims('BSK-VAL-TYPED-BELOW-ONE', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
      await itemPage.goto({ itemId: catalogItem.id });
      await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
      await itemPage.addToBag(2);
      await cartPage.goto();
      await cartPage.verifyPageIsOpen();
      const input = cartPage.quantityInput(catalogItem.name);

      await input.clear();
      await input.pressSequentially(typed);
      await input.press('Enter');

      await expect(input).toHaveValue('1');
      await expect(cartPage.summaryQuantity).toHaveText('1');
    });
  }

  test('Remove takes the line out of the bag', claims('BSK-WRITE-REMOVE', 'ui'), async ({ itemPage, cartPage, catalogItems }) => {
    const kept = await catalogItems.create();
    const removed = await catalogItems.create();
    await itemPage.goto({ itemId: kept.id });
    await itemPage.verifyPageIsOpen({ itemId: kept.id });
    await itemPage.addToBag();
    await itemPage.goto({ itemId: removed.id });
    await itemPage.verifyPageIsOpen({ itemId: removed.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.removeButton(removed.name).click();

    await expect(cartPage.item(removed.name)).toHaveCount(0);
    await expect(cartPage.item(kept.name)).toBeVisible();
  });

  test("removing the bag's last line shows the empty bag", claims('BSK-WRITE-REMOVE-LAST', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.removeButton(catalogItem.name).click();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test("the header's bag badge shows the count itself at 99 items", claims('BSK-UI-HEADER-OVER-99', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(catalogItem.name, 99);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 99 items`);
    await expect(cartPage.header.shoppingBagLink).toHaveText('99');
  });

  test("the header's bag badge shows 99+ above 99 items", claims('BSK-UI-HEADER-OVER-99', 'ui'), async ({ itemPage, cartPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(catalogItem.name, 100);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 100 items`);
    await expect(cartPage.header.shoppingBagLink).toHaveText('99+');
  });

  test("another user's bag doesn't hold what this user added", claims('BSK-AUTHZ-OWN-BAG', 'ui'), async ({ itemPage, cartPage, catalogItem, users }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();

    const anotherUser = await users.create();
    await users.logInAs(anotherUser);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('the bag keeps its items after logging out and back in', claims('BSK-READ-KEPT-AFTER-LOGOUT', 'ui'), async ({ itemPage, cartPage, catalogItem, loggedInUser, users }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await itemPage.header.logOut();

    await users.logInAs(loggedInUser);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(catalogItem.name)).toBeVisible();
  });

  test("a line shows the product's current price after the catalog price changes", claims('BSK-READ-CURRENT-PRICE', 'ui'), async ({ itemPage, cartPage, catalog, catalogItems }) => {
    const item = await catalogItems.create({ price: 12.5 });
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag();

    await catalog.updateItem(item.id, { price: 15 });
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$15.00');
  });

  test('pages still load when a product in the bag was deleted from the catalog', claims('BSK-READ-DELETED-PRODUCT', 'ui'), async ({ itemPage, cartPage, homePage, catalogItems }) => {
    const item = await catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag();
    await catalogItems.delete(item);

    // Known bug: once a bagged product is deleted from the catalog, every page hangs for that user.
    // The navigation is inside too: the hang can surface while loading or while waiting to render.
    await knownBug('issue-2026-11-30-24324', async () => {
      await cartPage.goto();
      await cartPage.verifyPageIsOpen();
      // The heading renders before the bag does; the bag's own content proves the cart loaded.
      await expect(cartPage.emptyHeading.or(cartPage.summary)).toBeVisible();
      await homePage.goto();
      await homePage.verifyPageIsOpen();
    });
  });

  test('placing an order empties the bag', claims('BSK-FX-EMPTY-AFTER-ORDER', 'ui'), async ({ itemPage, cartPage, checkoutPage, ordersPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await itemPage.addToBag();
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    await checkoutPage.placeOrderButton.click();
    await ordersPage.verifyPageIsOpen();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });
});

test.describe('Shopping bag, logged out', () => {
  test('the cart sends a logged-out visitor to the login page', claims('BSK-AUTHZ-CART-LOGIN', 'ui'), async ({ cartPage, loginPage }) => {
    await cartPage.goto();

    await loginPage.verifyPageIsOpen();
  });

  test('a logged-out visitor is offered Log in to purchase, which leads to the login page', claims('BSK-AUTHZ-ADD-LOGGED-OUT', 'ui'), async ({ itemPage, loginPage, catalogItem }) => {
    await itemPage.goto({ itemId: catalogItem.id });
    await itemPage.verifyPageIsOpen({ itemId: catalogItem.id });
    await expect(itemPage.addToBagButton).toBeHidden();

    await itemPage.logInToPurchaseButton.click();

    await loginPage.verifyPageIsOpen();
  });
});
