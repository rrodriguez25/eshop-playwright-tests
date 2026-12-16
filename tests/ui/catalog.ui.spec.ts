import { claims, expect, knownBug, test } from '../../fixtures/test';
import type { CatalogApiService, PaginatedCatalogItems } from '../../api/catalog-api-service';
import { HomePage, type SortOption } from '../../pages/home-page';
import { findSeededCatalogItem, itemCountsByBrand, itemCountsByType, seededTypesAndBrands, typeAndBrandWithNoProducts, typeAndBrandWithOneProduct, type NamedId } from '../../helpers/api/catalog';

/**
 * These tests read the shared catalog, so they filter by types and brands only seeded items have
 * (`seededTypesAndBrands`): other tests' items never change what they show.
 */
test.describe('Catalog filters', { tag: '@catalog' }, () => {
  test('Catalog - Choosing a second brand lists the products of either brand', claims('CAT-READ-FILTER-BRAND-ANY', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const [ofBrand, ofOtherBrand, expected] = await Promise.all([
      catalogApi.getItems({ brand: [brand.id], pageSize: 1 }),
      catalogApi.getItems({ brand: [otherBrand.id], pageSize: 1 }),
      catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageSize: HomePage.PAGE_SIZE }),
    ]);
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(otherBrand.name);

    await expect(homePage.productCount, 'products of either brand').toHaveText(`${Number(ofBrand.count) + Number(ofOtherBrand.count)} products`);
    await homePage.verifyProducts(productsOf(expected, [brand, otherBrand]));
  });

  test('Catalog - Choosing a brand with a type selected lists only products of both', claims('CAT-READ-FILTER-BRAND-AND-TYPE', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [, type], brands: [brand] } = await seededTypesAndBrands(catalogApi);
    const expected = await catalogApi.getItems({ type: [type.id], brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    // Precondition: the type and brand share products, so the check below isn't of an empty page.
    expect(expected.data.length, `products of type ${type.name} and brand ${brand.name}`).toBeGreaterThan(0);
    await homePage.gotoWithQuery({ type: type.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(brand.name);

    await expect(homePage.productCount).toHaveText(new RegExp(`^${expected.count} products?$`));
    await homePage.verifyProducts(productsOf(expected, [brand], [type]));
  });

  test('Catalog - Each brand filter counts the products of that brand within the chosen type', claims('CAT-READ-FACETS-BRAND-COUNTS', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [type] } = await seededTypesAndBrands(catalogApi);
    const counts = await itemCountsByBrand(catalogApi, [type.id]);
    await homePage.goto();
    await homePage.verifyPageIsOpen();

    await homePage.chooseType(type.name);

    await homePage.verifyBrandCounts(counts);
  });

  test('Catalog - Each type filter counts the products of that type within the chosen brands', claims('CAT-READ-FACETS-TYPE-COUNTS', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const counts = await itemCountsByType(catalogApi, [brand.id, otherBrand.id]);
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(otherBrand.name);

    await homePage.verifyTypeCounts(counts);
  });

  test('Catalog - Choosing a type lists only products of that type', claims('CAT-UI-FILTER-TYPE', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [type] } = await seededTypesAndBrands(catalogApi);
    const [expected, brands] = await Promise.all([
      catalogApi.getItems({ type: [type.id], pageSize: HomePage.PAGE_SIZE }),
      catalogApi.getBrands(),
    ]);
    await homePage.goto();
    await homePage.verifyPageIsOpen();

    await homePage.chooseType(type.name);

    await expect(homePage.productCount, `products of type ${type.name}`).toHaveText(`${expected.count} products`);
    await homePage.verifyProducts(productsOf(expected, brands.map(brand => ({ id: Number(brand.id), name: brand.brand })), [type]));
  });

  test('Catalog - Choosing a selected brand removes it from the selection', claims('CAT-UI-FILTER-TOGGLE', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const ofOtherBrand = await catalogApi.getItems({ brand: [otherBrand.id], pageSize: 1 });
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(brand.name);

    await homePage.verifySelectedFilters({ brands: [otherBrand.name], types: [] });
    await expect(homePage.productCount, `products of ${otherBrand.name} only`).toHaveText(`${ofOtherBrand.count} products`);
  });

  test('Catalog - Choosing All brands clears the brands and keeps the selected type', claims('CAT-UI-FILTER-ALL', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [, type], brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const ofType = await catalogApi.getItems({ type: [type.id], pageSize: 1 });
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id], type: type.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseAllBrands();

    await homePage.verifySelectedFilters({ brands: [], types: [type.name] });
    await expect(homePage.productCount, `products of type ${type.name}`).toHaveText(`${ofType.count} products`);
  });

  test('Catalog - Clear all filters in the filters panel clears every selected filter', claims('CAT-UI-FILTER-CLEAR-ALL', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { types: [, type], brands: [brand] } = await seededTypesAndBrands(catalogApi);
    await homePage.gotoWithQuery({ brand: brand.id, type: type.id });
    await homePage.verifyPageIsOpen();

    await homePage.clearAllFilters();

    await homePage.verifyPageIsOpen();
    await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.search === '');
    await homePage.verifySelectedFilters({ brands: [], types: [] });
  });

  test('Catalog - The filters offer no Clear all filters while none is selected', claims('CAT-UI-FILTER-CLEAR-ALL', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();

    await expect(homePage.allBrandsLink, 'the filters have rendered').toBeVisible();
    await expect(homePage.filtersClearAllLink).toBeHidden();
  });

  test('Catalog - The Filters heading counts the selected brands and types', claims('CAT-UI-FILTER-BADGE', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [, type], brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);

    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id], type: type.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.filtersSummary).toHaveText(`${HomePage.TEXTS.filters} 3`);
  });

  test('Catalog - The Filters heading shows no number while no filter is selected', claims('CAT-UI-FILTER-BADGE', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.verifyPageIsOpen();

    await expect(homePage.allBrandsLink, 'the filters have rendered').toBeVisible();
    await expect(homePage.filtersSummary).toHaveText(HomePage.TEXTS.filters);
  });

  test('Catalog - Choosing a filter from a later page goes back to the first page', claims('CAT-UI-FILTER-FIRST-PAGE', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const ofBrand = await catalogApi.getItems({ brand: [brand.id], pageSize: 1 });
    // Precondition: the brand's products fill more than one page, so page 2 exists.
    expect(Number(ofBrand.count), `products of ${brand.name}`).toBeGreaterThan(HomePage.PAGE_SIZE);
    await homePage.gotoWithQuery({ brand: brand.id, page: 2 });
    await homePage.verifyPageIsOpen();
    // Precondition: the test starts from a later page, so page 1 below is the filter's doing.
    await expect(homePage.currentPage).toHaveText('2');

    await homePage.chooseBrand(otherBrand.name);

    await expect(page, 'the address names no page').toHaveURL(url => !url.searchParams.has('page'));
    await expect(homePage.currentPage).toHaveText('1');
  });

  test('Catalog - A brand with no products of the chosen type is unavailable', claims('CAT-UI-FILTER-EMPTY-OPTION', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithNoProducts(catalogApi);
    await homePage.goto();
    await homePage.verifyPageIsOpen();

    await homePage.chooseType(type.name);

    await expect(homePage.brandFilter(brand.name)).toHaveAccessibleName(`${brand.name} 0`);
    await expect(homePage.brandFilter(brand.name)).toBeDisabled();
  });

  test('Catalog - A selected brand with no products of the chosen type stays available', claims('CAT-UI-FILTER-EMPTY-OPTION', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithNoProducts(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await homePage.verifySelectedFilters({ brands: [brand.name], types: [type.name] });
    await expect(homePage.brandFilter(brand.name)).toHaveAccessibleName(`${brand.name} 0`);
    await expect(homePage.brandFilter(brand.name)).toBeEnabled();
  });

  test('Catalog - A type with no products of the chosen brand is unavailable', claims('CAT-UI-FILTER-EMPTY-OPTION', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithNoProducts(catalogApi);
    await homePage.goto();
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(brand.name);

    await expect(homePage.typeFilter(type.name)).toHaveAccessibleName(`${type.name} 0`);
    await expect(homePage.typeFilter(type.name)).toBeDisabled();
  });

  test('Catalog - The All brands count is the number of products of the chosen type, whatever brand is chosen', claims('CAT-READ-FACETS-TOTALS', 'ui'), async ({ homePage, catalogApi }) => {
    // The second seeded type: it shares products with both seeded brands, so neither filter option is disabled.
    const { types: [, type], brands: [brand] } = await seededTypesAndBrands(catalogApi);
    const [ofType, ofTypeAndBrand] = await Promise.all([
      catalogApi.getItems({ type: [type.id], pageSize: 1 }),
      catalogApi.getItems({ type: [type.id], brand: [brand.id], pageSize: 1 }),
    ]);
    // Precondition: other brands have products of the type too, so a count narrowed by the chosen brand would differ.
    expect(Number(ofTypeAndBrand.count), `products of type ${type.name} and brand ${brand.name}`).toBeLessThan(Number(ofType.count));
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseType(type.name);

    await expect(homePage.allBrandsLink).toHaveAccessibleName(`${HomePage.TEXTS.allOption} ${ofType.count}`);
  });

  test('Catalog - The All types count is the number of products of the chosen brands, whatever type is chosen', claims('CAT-READ-FACETS-TOTALS', 'ui'), async ({ homePage, catalogApi }) => {
    // The second seeded type: it shares products with both seeded brands, so neither filter option is disabled.
    const { types: [, type], brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const [ofBrands, ofBrandsAndType] = await Promise.all([
      catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageSize: 1 }),
      catalogApi.getItems({ brand: [brand.id, otherBrand.id], type: [type.id], pageSize: 1 }),
    ]);
    // Precondition: the brands have products of other types too, so a count narrowed by the chosen type would differ.
    expect(Number(ofBrandsAndType.count), `products of brands ${brand.name}, ${otherBrand.name} and type ${type.name}`).toBeLessThan(Number(ofBrands.count));
    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.chooseBrand(otherBrand.name);

    await expect(homePage.allTypesLink).toHaveAccessibleName(`${HomePage.TEXTS.allOption} ${ofBrands.count}`);
  });

  test('Catalog - With no type chosen, the All brands count is the number of products in the catalog', claims('CAT-READ-FACETS-TOTALS', 'ui'), async ({ homePage }) => {
    // The unfiltered count above the grid is the whole catalog. Other tests create and delete
    // items, and the page reads the count and the filters with separate requests, so the page is
    // opened again until no change falls between them.
    await expect(async () => {
      await homePage.goto();

      await homePage.verifyPageIsOpen();
      await expect(homePage.allBrandsLink).toHaveAccessibleName(`${HomePage.TEXTS.allOption} ${await homePage.productTotal()}`);
    }).toPass({ timeout: 30_000 });
  });

  test('Catalog - With no brand chosen, the All types count is the number of products in the catalog', claims('CAT-READ-FACETS-TOTALS', 'ui'), async ({ homePage }) => {
    // As above: the page is opened again until no item another test creates or deletes falls
    // between its two requests.
    await expect(async () => {
      await homePage.goto();

      await homePage.verifyPageIsOpen();
      await expect(homePage.allTypesLink).toHaveAccessibleName(`${HomePage.TEXTS.allOption} ${await homePage.productTotal()}`);
    }).toPass({ timeout: 30_000 });
  });

  test('Catalog - The brand filters list the brands in alphabetical order', claims('CAT-UI-FILTER-ORDER', 'ui'), async ({ homePage, catalogApi }) => {
    const brands = (await catalogApi.getBrands()).map(brand => brand.brand);

    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await expect(homePage.brandFilterLabels).toHaveText([HomePage.TEXTS.allOption, ...brands.sort(nameOrder)]);
  });

  test('Catalog - The type filters list the types in alphabetical order', claims('CAT-UI-FILTER-ORDER', 'ui'), async ({ homePage, catalogApi }) => {
    const types = (await catalogApi.getTypes()).map(type => type.type);

    await homePage.goto();

    await homePage.verifyPageIsOpen();
    await expect(homePage.typeFilterLabels).toHaveText([HomePage.TEXTS.allOption, ...types.sort(nameOrder)]);
  });
});

/**
 * Like the filters' tests, these read the shared catalog through types and brands only seeded items
 * have, so their counts and pages stay put while other tests create items. The one test that pages
 * the whole catalog takes its page count from the count the same page shows.
 */
test.describe('Catalog list', { tag: '@catalog' }, () => {
  test('Catalog - A page lists 9 products under the number of matching products', claims('CAT-UI-CATALOG-PAGE-SIZE', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const matching = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageSize: 1 });
    // Precondition: more products match than one page holds, so the page size is what limits it.
    expect(Number(matching.count), `products of ${brand.name} or ${otherBrand.name}`).toBeGreaterThan(HomePage.PAGE_SIZE);

    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productCount).toHaveText(`${matching.count} products`);
    await expect(homePage.productLinks).toHaveCount(HomePage.PAGE_SIZE);
  });

  test('Catalog - The count reads 1 product when one product matches', claims('CAT-UI-CATALOG-COUNT-ONE', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithOneProduct(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productCount).toHaveText('1 product');
    await expect(homePage.productLinks).toHaveCount(1);
  });

  test('Catalog - A product card shows the product picture', claims('CAT-UI-CATALOG-CARD', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand, item } = await onlyProductOfTypeAndBrand(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await homePage.verifyProductPicture(item.name, item.id);
  });

  test('Catalog - A product card shows the product brand', claims('CAT-UI-CATALOG-CARD', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await onlyProductOfTypeAndBrand(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productBrands).toHaveText([brand.name]);
  });

  test('Catalog - A product card shows the product name', claims('CAT-UI-CATALOG-CARD', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand, item } = await onlyProductOfTypeAndBrand(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productNames).toHaveText([item.name]);
  });

  test('Catalog - A product card shows the product price', claims('CAT-UI-CATALOG-CARD', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand, item } = await onlyProductOfTypeAndBrand(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productPrices).toHaveText([priceText(item.price)]);
  });

  test('Catalog - Choosing a product card opens that product page', claims('CAT-UI-CATALOG-CARD', 'ui'), async ({ homePage, itemPage, catalogApi }) => {
    const { type, brand, item } = await onlyProductOfTypeAndBrand(catalogApi);
    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.productLink(item.name).click();

    await itemPage.verifyPageIsOpen({ itemId: item.id });
    await expect(itemPage.productName).toHaveText(item.name);
  });

  test('Catalog - Next opens the next page and keeps the selected filters', claims('CAT-UI-CATALOG-PAGING', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const brands = [brand, otherBrand];
    const secondPage = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageIndex: 1, pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });
    await homePage.verifyPageIsOpen();

    await homePage.nextPageLink.click();

    await expect(page).toHaveURL(pageAddress(brands, 2));
    await expect(homePage.currentPage).toHaveText('2');
    await homePage.verifySelectedFilters({ brands: [brand.name, otherBrand.name], types: [] });
    await homePage.verifyProducts(productsOf(secondPage, brands));
  });

  test('Catalog - Prev opens the previous page and keeps the selected filters', claims('CAT-UI-CATALOG-PAGING', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const brands = [brand, otherBrand];
    const firstPage = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageIndex: 0, pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id], page: 2 });
    await homePage.verifyPageIsOpen();

    await homePage.previousPageLink.click();

    await expect(page).toHaveURL(pageAddress(brands, 1));
    await expect(homePage.currentPage).toHaveText('1');
    await homePage.verifySelectedFilters({ brands: [brand.name, otherBrand.name], types: [] });
    await homePage.verifyProducts(productsOf(firstPage, brands));
  });

  test('Catalog - A page number opens that page and keeps the selected filters', claims('CAT-UI-CATALOG-PAGING', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const brands = [brand, otherBrand];
    const thirdPage = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageIndex: 2, pageSize: HomePage.PAGE_SIZE });
    // Precondition: page 3 is the last page. Page 1 links only to its neighbour and the last page,
    // so that is the only way it links to 3, a page Next alone wouldn't reach.
    expect(Math.ceil(Number(thirdPage.count) / HomePage.PAGE_SIZE), `pages of ${brand.name} or ${otherBrand.name}; page 1 links to 3 only when it is the last`).toBe(3);
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });
    await homePage.verifyPageIsOpen();

    await homePage.pageLink(3).click();

    await expect(page).toHaveURL(pageAddress(brands, 3));
    await expect(homePage.currentPage).toHaveText('3');
    await homePage.verifySelectedFilters({ brands: [brand.name, otherBrand.name], types: [] });
    await homePage.verifyProducts(productsOf(thirdPage, brands));
  });

  test('Catalog - Prev is disabled on the first page', claims('CAT-UI-CATALOG-PAGING-ENDS', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);

    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });

    await homePage.verifyPageIsOpen();
    await expect(homePage.currentPage).toHaveText('1');
    await expect(homePage.previousPageControl).toHaveAttribute('aria-disabled', 'true');
    await expect(homePage.previousPageLink).toHaveCount(0);
  });

  test('Catalog - Next is disabled on the last page', claims('CAT-UI-CATALOG-PAGING-ENDS', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const matching = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageSize: 1 });
    const lastPage = Math.ceil(Number(matching.count) / HomePage.PAGE_SIZE);

    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id], page: lastPage });

    await homePage.verifyPageIsOpen();
    await expect(homePage.currentPage).toHaveText(String(lastPage));
    await expect(homePage.nextPageControl).toHaveAttribute('aria-disabled', 'true');
    await expect(homePage.nextPageLink).toHaveCount(0);
  });

  test('Catalog - Page numbers show the first, last and neighbouring pages with gaps between', claims('CAT-UI-CATALOG-PAGING-NUMBERS', 'ui'), async ({ homePage }) => {
    const current = 5;

    await homePage.gotoWithQuery({ page: current });

    await homePage.verifyPageIsOpen();
    // The last page follows from the count this same page shows, so items other tests create
    // or delete can't make the two disagree.
    const shown = Number((await homePage.productCount.textContent())?.match(/^(\d+)/)?.[1]);
    const lastPage = Math.ceil(shown / HomePage.PAGE_SIZE);
    expect(lastPage, 'pages in the whole catalog, enough for a gap after page 6').toBeGreaterThanOrEqual(current + 3);
    const gap = HomePage.TEXTS.pageGap;
    await expect(homePage.pageNumbers).toHaveText(['1', gap, '4', '5', '6', gap, String(lastPage)]);
    await expect(homePage.currentPage).toHaveText(String(current));
  });

  test('Catalog - A result that fits on one page shows no page navigation', claims('CAT-UI-CATALOG-ONE-PAGE', 'ui'), async ({ homePage, catalogApi }) => {
    const { types: [, type] } = await seededTypesAndBrands(catalogApi);
    const ofType = await catalogApi.getItems({ type: [type.id], pageSize: 1 });
    // Precondition: the type has products, and they fit on one page.
    expect(Number(ofType.count), `products of type ${type.name}`).toBeGreaterThan(0);
    expect(Number(ofType.count), `products of type ${type.name}`).toBeLessThanOrEqual(HomePage.PAGE_SIZE);

    await homePage.gotoWithQuery({ type: type.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.productLinks).toHaveCount(Number(ofType.count));
    await expect(homePage.pagination).toBeHidden();
  });

  test('Catalog - With no matching product the catalog says so and offers Clear all filters', claims('CAT-UI-CATALOG-EMPTY', 'ui'), async ({ homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithNoProducts(catalogApi);

    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });

    await homePage.verifyPageIsOpen();
    await expect(homePage.emptyHeading).toBeVisible();
    await expect(homePage.emptyClearFiltersLink).toBeVisible();
    await expect(homePage.productCount).toBeHidden();
  });

  test('Catalog - Clear all filters on the empty catalog shows the whole catalog', claims('CAT-UI-CATALOG-EMPTY', 'ui'), async ({ page, homePage, catalogApi }) => {
    const { type, brand } = await typeAndBrandWithNoProducts(catalogApi);
    await homePage.gotoWithQuery({ type: type.id, brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.emptyClearFiltersLink.click();

    await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.pathname === '/' && url.search === '');
    await homePage.verifySelectedFilters({ brands: [], types: [] });
    await expect(homePage.productLinks).toHaveCount(HomePage.PAGE_SIZE);
    await expect(homePage.pagination, 'the whole catalog spans several pages').toBeVisible();
  });
});

/**
 * The sort control reorders the cards of the page shown, in the browser. These tests read pages of
 * brands only seeded items have, so other tests' items never change what they sort. Each test's
 * browser starts with no saved sort choice, so the page opens in name order.
 */
test.describe('Catalog sort', { tag: '@catalog' }, () => {
  const { nameAscending, nameDescending, priceAscending, priceDescending } = HomePage.TEXTS.sortOptions;

  test('Catalog - Sorting by Name: Z to A lists the products in reverse name order', claims('CAT-UI-SORT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.sortBy(nameDescending);

    await homePage.verifyProductOrder(namesSortedBy(shown, nameDescending));
  });

  test('Catalog - Sorting by Name: A to Z lists the products in name order', claims('CAT-UI-SORT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();
    // The page opens in name order; sorting another way first makes the choice below do the work.
    await homePage.sortBy(priceDescending);

    await homePage.sortBy(nameAscending);

    await homePage.verifyProductOrder(namesSortedBy(shown, nameAscending));
  });

  test('Catalog - Sorting by Price: Low to High lists the cheapest product first', claims('CAT-UI-SORT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.sortBy(priceAscending);

    await homePage.verifyProductOrder(namesSortedBy(shown, priceAscending));
  });

  test('Catalog - Sorting by Price: High to Low lists the dearest product first', claims('CAT-UI-SORT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();

    await homePage.sortBy(priceDescending);

    await homePage.verifyProductOrder(namesSortedBy(shown, priceDescending));
  });

  test('Catalog - Sorting by price lists products of equal price in name order', claims('CAT-UI-SORT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    const prices = shown.data.map(item => Number(item.price));
    // Precondition: the page has products of equal price, so their order is the tie-break's.
    expect(new Set(prices).size, `distinct prices on the first page of ${brand.name}`).toBeLessThan(prices.length);
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();
    // In reverse name order, products of equal price only end up in name order by the tie-break.
    await homePage.sortBy(nameDescending);

    await homePage.sortBy(priceAscending);

    await homePage.verifyProductOrder(namesSortedBy(shown, priceAscending));
  });

  test('Catalog - The chosen sort order stays selected and applied on the next catalog page', claims('CAT-UI-SORT-KEPT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    const secondPage = await catalogApi.getItems({ brand: [brand.id, otherBrand.id], pageIndex: 1, pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });
    await homePage.verifyPageIsOpen();
    await homePage.sortBy(priceDescending);

    await homePage.nextPageLink.click();

    await expect(homePage.currentPage).toHaveText('2');
    await homePage.verifySortOrder(priceDescending);
    await homePage.verifyProductOrder(namesSortedBy(secondPage, priceDescending));
  });

  test('Catalog - The chosen sort order is still selected and applied when the catalog is opened again', claims('CAT-UI-SORT-KEPT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [, brand] } = await seededTypesAndBrands(catalogApi);
    const shown = await catalogApi.getItems({ brand: [brand.id], pageSize: HomePage.PAGE_SIZE });
    await homePage.gotoWithQuery({ brand: brand.id });
    await homePage.verifyPageIsOpen();
    await homePage.sortBy(priceDescending);

    await homePage.gotoWithQuery({ brand: brand.id });

    await homePage.verifyPageIsOpen();
    await homePage.verifySortOrder(priceDescending);
    await homePage.verifyProductOrder(namesSortedBy(shown, priceDescending));
  });

  test('Catalog - Sorted by price from low to high, the next page costs at least as much as the page before', claims('CAT-UI-SORT-WHOLE-RESULT', 'ui'), async ({ homePage, catalogApi }) => {
    const { brands: [brand, otherBrand] } = await seededTypesAndBrands(catalogApi);
    await homePage.gotoWithQuery({ brand: [brand.id, otherBrand.id] });
    await homePage.verifyPageIsOpen();
    await expect(homePage.productLinks, 'the first page has loaded').toHaveCount(HomePage.PAGE_SIZE);
    await homePage.sortBy(priceAscending);
    // Sorted from low to high, the last product on the page is the dearest one shown.
    const lastPrice = await homePage.highestPrice();

    await homePage.nextPageLink.click();

    await expect(homePage.currentPage).toHaveText('2');
    // Bug: the sort reorders only the page shown, so the next page starts below the last price.
    await knownBug('issue-2026-12-15-37655', async () => {
      await homePage.verifyEveryPriceAtLeast(lastPrice);
    });
  });
});

/**
 * Header links. They open the catalog from an item page, a seeded item's (seeded data is only read),
 * so the click is what brings the shopper back.
 */
test.describe('Catalog navigation', { tag: '@catalog' }, () => {
  test('Catalog - The header Shop all link opens the catalog', claims('CAT-ROUTE-SHOP-ALL', 'ui'), async ({ page, homePage, itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.header.shopAllLink.click();

    await homePage.verifyPageIsOpen();
    await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.search === '');
  });

  test('Catalog - The header logo opens the catalog', claims('CAT-ROUTE-SHOP-ALL', 'ui'), async ({ page, homePage, itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);
    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.header.homeLink.click();

    await homePage.verifyPageIsOpen();
    await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.search === '');
  });
});

/**
 * The one product of a seeded type and brand that share exactly one, so filtering by both shows its
 * card alone while other tests create items.
 */
async function onlyProductOfTypeAndBrand(catalogApi: CatalogApiService): Promise<{ type: NamedId; brand: NamedId; item: { id: number; name: string; price: number } }> {
  const { type, brand } = await typeAndBrandWithOneProduct(catalogApi);
  const { data: [item] } = await catalogApi.getItems({ type: [type.id], brand: [brand.id], pageSize: 1 });
  if (!item) throw new Error(`No product of type ${type.name} and brand ${brand.name}`);
  return { type, brand, item: { id: Number(item.id), name: item.name, price: Number(item.price) } };
}

/** A price as the catalog shows it: a dollar sign, thousands separators and two decimals ("$1,299.50"). */
function priceText(price: number): string {
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

/** How each sort option orders two products, before the tie-break by name. */
const SORT_ORDERS: Record<SortOption, (a: { name: string; price: number }, b: { name: string; price: number }) => number> = {
  [HomePage.TEXTS.sortOptions.nameAscending]: (a, b) => nameOrder(a.name, b.name),
  [HomePage.TEXTS.sortOptions.nameDescending]: (a, b) => nameOrder(b.name, a.name),
  [HomePage.TEXTS.sortOptions.priceAscending]: (a, b) => a.price - b.price,
  [HomePage.TEXTS.sortOptions.priceDescending]: (a, b) => b.price - a.price,
};

/** The names of an item list page's items in the order a sort option should show them: equal ones in name order. */
function namesSortedBy(page: PaginatedCatalogItems, option: SortOption): string[] {
  return page.data
    .map(item => ({ name: item.name, price: Number(item.price) }))
    .sort((a, b) => SORT_ORDERS[option](a, b) || nameOrder(a.name, b.name))
    .map(product => product.name);
}

/** The catalog's address for a page of these brands: no `page` value on the first page. */
function pageAddress(brands: NamedId[], pageNumber: number): (url: URL) => boolean {
  return url => {
    const brandIds = url.searchParams.getAll('brand').map(Number);
    const pageValue = url.searchParams.get('page');
    return brandIds.length === brands.length
      && brands.every(brand => brandIds.includes(brand.id))
      && (pageNumber === 1 ? pageValue === null : pageValue === String(pageNumber));
  };
}

/**
 * The name and brand name of each item on an item list page. Throws when an item isn't of one of
 * the brands, or of one of the types when given, so the expected list checks the filter itself.
 */
function productsOf(page: PaginatedCatalogItems, brands: NamedId[], types?: NamedId[]): { name: string; brand: string }[] {
  return page.data.map(item => {
    const brand = brands.find(candidate => candidate.id === Number(item.catalogBrandId));
    if (!brand) throw new Error(`${item.name} has brand ${item.catalogBrandId}, not one of the filtered brands`);
    if (types && !types.some(type => type.id === Number(item.catalogTypeId))) {
      throw new Error(`${item.name} has type ${item.catalogTypeId}, not one of the filtered types`);
    }
    return { name: item.name, brand: brand.name };
  });
}
