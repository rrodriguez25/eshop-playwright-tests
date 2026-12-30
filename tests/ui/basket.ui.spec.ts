import { claims, expect, knownBug, test } from '../../fixtures/test';
import { addItemToBag } from '../../helpers/ui/basket';
import { HeaderBar } from '../../pages/components/header-bar';
import { ItemPage } from '../../pages/item-page';

test.describe('Shopping bag', { tag: '@basket' }, () => {
  // Each test is logged in as a user of its own, so the bag starts empty and no other test sees it.
  test.use({ user: 'new' });

  test('Basket - Empty bag shows the empty-bag message', claims('BSK-READ-EMPTY', 'ui'), async ({ cartPage }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('Basket - Adding a product puts it in the bag with quantity 1', claims('BSK-WRITE-ADD', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.addToBagButton.click();
    await expect(itemPage.inBagNotice).toBeVisible();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(item.name)).toBeVisible();
    await expect(cartPage.quantityInput(item.name)).toHaveValue('1');
  });

  test('Basket - Item page shows how many of the product are in the bag', claims('BSK-WRITE-IN-BAG-NOTICE', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag(2);

    await expect(itemPage.inBagNotice).toHaveText(`2 ${ItemPage.TEXTS.inBag} ${ItemPage.TEXTS.shoppingBag}`);
  });

  test('Basket - Header names a one-item bag in the singular', claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);

    await expect(itemPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 1 item`);
  });

  test("Basket - Header names the bag's total quantity", claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 3);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 3 items`);
  });

  test("Basket - Line shows the product's name and unit price", claims('BSK-READ-LINE', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create({ price: 12.5 });
    await addItemToBag(itemPage, item);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(item.name)).toBeVisible();
    await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$12.50');
  });

  test('Basket - Line total is unit price times quantity', claims('BSK-READ-LINE-TOTAL', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create({ price: 12.5 });
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 3);

    await expect(cartPage.itemTotal(item.name)).toHaveText('$37.50');
  });

  test('Basket - Summary shows the total quantity of all lines', claims('BSK-READ-SUMMARY-QUANTITY', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const first = await testData.catalogItems.create();
    const second = await testData.catalogItems.create();
    await addItemToBag(itemPage, first, 2);
    await addItemToBag(itemPage, second, 3);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.summaryQuantity).toHaveText('5');
  });

  test('Basket - Summary total is the sum of the line totals', claims('BSK-READ-SUMMARY-TOTAL', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const first = await testData.catalogItems.create({ price: 12.5 });
    const second = await testData.catalogItems.create({ price: 7.25 });
    await addItemToBag(itemPage, first, 2);
    await addItemToBag(itemPage, second, 3);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    // 2 × $12.50 + 3 × $7.25
    await expect(cartPage.summaryTotal).toHaveText('$46.75');
  });

  test("Basket - Empty bag's Start shopping link opens the catalog", claims('BSK-ROUTE-START-SHOPPING', 'ui'), async ({ cartPage, homePage }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.startShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });

  test('Basket - Check out opens the checkout page', claims('BSK-ROUTE-CHECKOUT', 'ui'), async ({ itemPage, cartPage, checkoutPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.checkOutLink.click();

    await checkoutPage.verifyPageIsOpen();
  });

  test('Basket - Continue shopping opens the catalog', claims('BSK-ROUTE-CONTINUE', 'ui'), async ({ itemPage, cartPage, homePage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.continueShoppingLink.click();

    await homePage.verifyPageIsOpen();
  });

  test('Basket - Adding a product already in the bag raises its quantity, not its lines', claims('BSK-WRITE-ADD-AGAIN', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag(2);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.itemRows).toHaveCount(1);
    await expect(cartPage.quantityInput(item.name)).toHaveValue('2');
  });

  test('Basket - Increase button raises the quantity by 1', claims('BSK-WRITE-INCREASE', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.increaseQuantityButton(item.name).click();

    // The box shows the posted value; the summary is read back from the bag.
    await expect(cartPage.quantityInput(item.name)).toHaveValue('2');
    await expect(cartPage.summaryQuantity).toHaveText('2');
  });

  test('Basket - Decrease button lowers the quantity by 1', claims('BSK-WRITE-DECREASE', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item, 2);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.decreaseQuantityButton(item.name).click();

    // The box shows the posted value; the summary is read back from the bag.
    await expect(cartPage.quantityInput(item.name)).toHaveValue('1');
    await expect(cartPage.summaryQuantity).toHaveText('1');
  });

  test('Basket - Decrease button is disabled at quantity 1', claims('BSK-VAL-DECREASE-AT-ONE', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);

    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.decreaseQuantityButton(item.name)).toBeDisabled();
  });

  test('Basket - Typed quantity is kept after reloading the cart', claims('BSK-WRITE-TYPED-QUANTITY', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 4);
    await expect(cartPage.summaryQuantity).toHaveText('4');
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.quantityInput(item.name)).toHaveValue('4');
  });

  // `e` is what a user can type into a number box that isn't a number: the box is then empty.
  for (const typed of ['0', '-3', 'e']) {
    test(`Basket - Typed quantity "${typed}" becomes 1`, claims('BSK-VAL-TYPED-BELOW-ONE', 'ui'), async ({ itemPage, cartPage, testData }) => {
      const item = await testData.catalogItems.create();
      await addItemToBag(itemPage, item, 2);
      await cartPage.goto();
      await cartPage.verifyPageIsOpen();
      const input = cartPage.quantityInput(item.name);

      await input.clear();
      await input.pressSequentially(typed);
      await input.press('Enter');

      await expect(input).toHaveValue('1');
      await expect(cartPage.summaryQuantity).toHaveText('1');
    });
  }

  test('Basket - Remove takes the line out of the bag', claims('BSK-WRITE-REMOVE', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const kept = await testData.catalogItems.create();
    const removed = await testData.catalogItems.create();
    await addItemToBag(itemPage, kept);
    await addItemToBag(itemPage, removed);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.removeButton(removed.name).click();

    await expect(cartPage.item(removed.name)).toHaveCount(0);
    await expect(cartPage.item(kept.name)).toBeVisible();
  });

  test('Basket - Removing the last line shows the empty bag', claims('BSK-WRITE-REMOVE-LAST', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.removeButton(item.name).click();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('Basket - Header badge shows the count at 99 items', claims('BSK-UI-HEADER-OVER-99', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 99);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 99 items`);
    await expect(cartPage.header.shoppingBagLink).toHaveText('99');
  });

  test('Basket - Header badge shows 99+ above 99 items', claims('BSK-UI-HEADER-OVER-99', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(item.name, 100);

    await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 100 items`);
    await expect(cartPage.header.shoppingBagLink).toHaveText('99+');
  });

  test("Basket - Another user's bag doesn't hold this user's items", claims('BSK-AUTHZ-OWN-BAG', 'ui'), async ({ itemPage, cartPage, testData, logInAs }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);

    const anotherUser = await testData.users.create();
    await logInAs(anotherUser);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });

  test('Basket - Bag keeps its items after logging out and back in', claims('BSK-READ-KEPT-AFTER-LOGOUT', 'ui'), async ({ itemPage, cartPage, testData, loggedInUser, logInAs }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await itemPage.header.logOut();

    await logInAs(loggedInUser);
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(item.name)).toBeVisible();
  });

  test("Basket - Line shows the product's current price after a price change", claims('BSK-READ-CURRENT-PRICE', 'ui'), async ({ itemPage, cartPage, catalogApi, testData }) => {
    const item = await testData.catalogItems.create({ price: 12.5 });
    await addItemToBag(itemPage, item);

    await catalogApi.updateItem(item.id, { price: 15 });
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$15.00');
  });

  test('Basket - Pages still load after a bagged product is deleted from the catalog', claims('BSK-READ-DELETED-PRODUCT', 'ui'), async ({ itemPage, cartPage, homePage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await testData.catalogItems.delete(item);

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

  test('Basket - Placing an order empties the bag', claims('BSK-FX-EMPTY-AFTER-ORDER', 'ui'), async ({ itemPage, cartPage, checkoutPage, ordersPage, testData }) => {
    const item = await testData.catalogItems.create();
    await addItemToBag(itemPage, item);
    await checkoutPage.goto();
    await checkoutPage.verifyPageIsOpen();

    await checkoutPage.placeOrderButton.click();
    await ordersPage.verifyPageIsOpen();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.emptyHeading).toBeVisible();
  });
});

test.describe('Shopping bag, logged out', { tag: '@basket' }, () => {
  test('Basket - Cart sends a logged-out visitor to the login page', claims('BSK-AUTHZ-CART-LOGIN', 'ui'), async ({ cartPage, loginPage }) => {
    await cartPage.goto();

    await loginPage.verifyPageIsOpen();
  });

  test('Basket - Logged-out visitor gets Log in to purchase, which opens the login page', claims('BSK-AUTHZ-ADD-LOGGED-OUT', 'ui'), async ({ itemPage, loginPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await expect(itemPage.addToBagButton).toBeHidden();

    await itemPage.logInToPurchaseButton.click();

    await loginPage.verifyPageIsOpen();
  });
});

test.describe('Shopping bag, managing the bag, critical', { tag: ['@basket', '@catalog', '@critical'] }, () => {
  // The bag starts empty and belongs to this test alone.
  test.use({ user: 'new' });

  test('Basket - A customer adds products, changes a quantity and removes one, and the bag keeps the rest at the right total', claims('BSK-WRITE-MANAGE-BAG', 'ui'), async ({ itemPage, cartPage, testData }) => {
    const kept = await testData.catalogItems.create({ price: 12.5 });
    const changed = await testData.catalogItems.create({ price: 7.25 });
    const removed = await testData.catalogItems.create({ price: 3 });
    for (const item of [kept, changed, removed]) {
      await itemPage.goto({ itemId: item.id });
      await itemPage.verifyPageIsOpen({ itemId: item.id });
      await itemPage.addToBag();
    }
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await cartPage.setQuantity(changed.name, 3);
    await cartPage.removeButton(removed.name).click();
    await expect(cartPage.item(removed.name)).toHaveCount(0);
    // Read back from the bag, not from what the page last rendered.
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.itemRows).toHaveCount(2);
    await expect(cartPage.quantityInput(kept.name)).toHaveValue('1');
    await expect(cartPage.itemTotal(kept.name)).toHaveText('$12.50');
    await expect(cartPage.quantityInput(changed.name)).toHaveValue('3');
    await expect(cartPage.itemTotal(changed.name)).toHaveText('$21.75');
    await expect(cartPage.summaryQuantity).toHaveText('4');
    // $12.50 + 3 × $7.25
    await expect(cartPage.summaryTotal).toHaveText('$34.25');
  });
});

test.describe('Shopping bag, a guest who logs in to buy', { tag: ['@basket', '@identity', '@catalog', '@critical'] }, () => {
  test('Basket - A guest logs in to buy, comes back to the item and adds it to the bag', claims('BSK-WRITE-GUEST-LOGIN-TO-BUY', 'ui'), async ({ itemPage, loginPage, cartPage, testData }) => {
    const user = await testData.users.create();
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.logInToPurchaseButton.click();
    await loginPage.verifyPageIsOpen();
    await loginPage.logIn(user);
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.addToBag();
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.item(item.name)).toBeVisible();
  });
});
