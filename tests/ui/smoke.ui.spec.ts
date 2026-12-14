import { claims, expect, test } from '../../fixtures/test';

test.describe('Home page', { tag: ['@catalog', '@smoke'] }, () => {
  test('Catalog - Home page loads', claims('CAT-UI-HOME-OPENS', 'ui'), async ({ homePage }) => {
    const response = await homePage.goto();

    expect(response?.ok()).toBe(true);
    await homePage.verifyPageIsOpen();
  });
});

test.describe('Item page', { tag: ['@catalog', '@smoke'] }, () => {
  test('Catalog - Item page loads for an existing item', claims('CAT-UI-ITEM-OPENS', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();

    const response = await itemPage.goto({ itemId: item.id });

    expect(response?.ok()).toBe(true);
    await itemPage.verifyPageIsOpen({ itemId: item.id });
  });
});

test.describe('Cart page', { tag: ['@basket', '@smoke'] }, () => {
  // Opening the cart only reads alice's basket, so the shared static user is safe here.
  test.use({ user: 'alice' });

  test('Basket - Cart page loads for a logged-in user', async ({ cartPage }) => {
    const response = await cartPage.goto();

    expect(response?.ok()).toBe(true);
    await cartPage.verifyPageIsOpen();
  });
});
