import { claims, expect, test } from '../../fixtures/test';
import type { PaginatedCatalogItems } from '../../api/catalog-api-service';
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
});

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
