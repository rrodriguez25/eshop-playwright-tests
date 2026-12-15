import { claims, expect, test } from '../../fixtures/test';
import type { CatalogApiService, PaginatedCatalogItems } from '../../api/catalog-api-service';
import { HomePage } from '../../pages/home-page';
import { itemCountsByBrand, itemCountsByType, seededTypesAndBrands, type NamedId } from '../../helpers/api/catalog';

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
});

/**
 * A type and a brand, of those only seeded items have, that share no product, so their counts stay
 * zero while other tests create items.
 */
async function typeAndBrandWithNoProducts(catalogApi: CatalogApiService): Promise<{ type: NamedId; brand: NamedId }> {
  const { types, brands } = await seededTypesAndBrands(catalogApi);
  const pairs = types.flatMap(type => brands.map(brand => ({ type, brand })));
  const counts = await Promise.all(pairs.map(({ type, brand }) => catalogApi.getItems({ type: [type.id], brand: [brand.id], pageSize: 1 })));
  const empty = pairs.find((_, index) => Number(counts[index]?.count) === 0);
  if (!empty) throw new Error('No seeded type and brand without shared products: is eShop seeded?');
  return empty;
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
