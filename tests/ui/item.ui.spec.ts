import { claims, expect, knownBug, test } from '../../fixtures/test';
import { findSeededCatalogItem, seededTypesAndBrands } from '../../helpers/api/catalog';
import { HomePage } from '../../pages/home-page';

// The item route takes an int; no catalog item has the largest one.
const MISSING_ITEM_ID = 2147483647;

test.describe('Item page', { tag: '@catalog' }, () => {
  test('Catalog - Item page shows the item name as its heading', claims('CAT-UI-ITEM-DETAILS', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.productName).toHaveText(item.name);
  });

  test('Catalog - Item page shows the item brand', claims('CAT-UI-ITEM-DETAILS', 'ui'), async ({ itemPage, testData, catalogApi }) => {
    // The last brand by name, so the item's brand isn't the default one other tests' items get.
    const brand = (await catalogApi.getBrands()).at(-1);
    if (!brand) throw new Error('eShop has no catalog brands');
    const item = await testData.catalogItems.create({ catalogBrandId: Number(brand.id) });

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.brand).toHaveText(brand.brand);
  });

  test('Catalog - Item page shows the item description', claims('CAT-UI-ITEM-DETAILS', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create({ description: 'Lightweight daypack with a padded laptop sleeve' });

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.description).toHaveText(item.description);
  });

  test('Catalog - Item page shows the item price', claims('CAT-UI-ITEM-DETAILS', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create({ price: 37.45 });

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.price).toHaveText('$37.45');
  });

  test('Catalog - Item page shows a price of 1,000 or more with thousands separators', claims('CAT-UI-ITEM-PRICE-FORMAT', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create({ price: 1234.5 });

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.price).toHaveText('$1,234.50');
  });

  test('Catalog - Item page shows the new price after the price changes', claims('CAT-UI-ITEM-PRICE-CHANGED', 'ui'), async ({ itemPage, testData, catalogApi }) => {
    const item = await testData.catalogItems.create({ price: 20 });
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    // Precondition: the page showed the old price before the change.
    await expect(itemPage.price).toHaveText('$20.00');

    await catalogApi.updateItem(item.id, { price: 25.5 });
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.price).toHaveText('$25.50');
  });

  test('Catalog - Choosing the item picture opens an enlarged view of it', claims('CAT-UI-ITEM-ZOOM', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.zoomImageButton.click();

    await expect(itemPage.imageDialog).toBeVisible();
    await expect(itemPage.enlargedImage).toBeVisible();
    await expect(itemPage.enlargedImage).toHaveAccessibleName(item.name);
  });

  test('Catalog - Close image closes the enlarged item picture', claims('CAT-UI-ITEM-ZOOM', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await itemPage.zoomImageButton.click();

    await itemPage.closeImageButton.click();

    await expect(itemPage.imageDialog).toBeHidden();
  });

  test('Catalog - Missing item shows a not-found message', claims('CAT-UI-ITEM-NOT-FOUND', 'ui'), async ({ itemPage }) => {
    // Known bug: eShop answers 404 with an empty body, so the not-found message never renders.
    // The navigation is inside the wrapper because the bug shows there too: a headed Chromium
    // (VS Code with "Show browser", --headed) rejects the empty 404 and goto throws, while a
    // headless one loads a blank page and the heading never appears.
    await knownBug('issue-2026-11-25-49350', async () => {
      await itemPage.goto({ itemId: MISSING_ITEM_ID });
      await expect(itemPage.notFoundHeading).toBeVisible();
      await expect(itemPage.notFoundMessage).toBeVisible();
    });
  });

  test('Catalog - Back to catalog returns to the filtered catalog page the item was opened from', claims('CAT-ROUTE-ITEM-BACK-FILTERED', 'ui'), async ({ page, homePage, catalogApi }) => {
    // A brand only seeded items have, so its second page stays put while other tests create items.
    const { brands: [brand] } = await seededTypesAndBrands(catalogApi);
    const { data: [product] } = await catalogApi.getItems({ brand: [brand.id], pageIndex: 1, pageSize: HomePage.PAGE_SIZE });
    if (!product) throw new Error(`Brand ${brand.name} has no second catalog page`);
    await homePage.gotoWithQuery({ brand: brand.id, page: 2 });
    await homePage.verifyPageIsOpen();
    const itemPage = await homePage.openProduct(product.name, brand.name);

    await itemPage.backToCatalogLink.click();

    await homePage.verifyPageIsOpen();
    await expect(page, 'the address names the brand and page 2').toHaveURL(url =>
      url.searchParams.getAll('brand').join() === String(brand.id) && url.searchParams.get('page') === '2');
    await homePage.verifySelectedFilters({ brands: [brand.name], types: [] });
    await expect(homePage.currentPage).toHaveText('2');
  });

  test('Catalog - Back to catalog on an item page opened directly goes to the unfiltered catalog', claims('CAT-ROUTE-ITEM-BACK-DIRECT', 'ui'), async ({ page, homePage, itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.backToCatalogLink.click();

    await homePage.verifyPageIsOpen();
    await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.search === '');
    await homePage.verifySelectedFilters({ brands: [], types: [] });
  });

  for (const itemId of [0, -1]) {
    test(`Catalog - Item id ${itemId} shows a not-found message`, claims('CAT-UI-ITEM-ID-INVALID', 'ui'), async ({ itemPage }) => {
      // Known bug: an id of 0 or less answers 500, as the page catches only the Catalog API's 404.
      // The navigation is inside the wrapper: once the 400 is handled, the page may answer an
      // empty 404 like a missing item (issue-2026-11-25-49350), which makes goto throw when headed.
      // So a fix of this bug alone still fails here: it shows as fixed only once 49350 is fixed too.
      await knownBug('issue-2026-12-15-63894', async () => {
        await itemPage.goto({ itemId });
        await expect(itemPage.notFoundHeading).toBeVisible();
        await expect(itemPage.notFoundMessage).toBeVisible();
      });
    });
  }
});
