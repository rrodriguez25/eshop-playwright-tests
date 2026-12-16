import { claims, expect, test } from '../../fixtures/test';
import type { GetItemsParams, NewCatalogItem } from '../../api/catalog-api-service';
import { createCatalogItem, itemCountsByBrand, itemCountsByType, seededTypesAndBrands, twoTypesAndBrands } from '../../helpers/api/catalog';
import { uniqueName } from '../../helpers/setup/unique';

/** A page large enough to hold every item of one type or brand, or the whole catalog. */
const WHOLE_LIST = { pageSize: 1000 };

/**
 * Seeded items, read only, whose pictures are files eShop ships in its Catalog API's Pics folder,
 * the only pictures it serves (seeded item n names `n.webp`).
 */
const PICTURE_ITEM_ID = 7;
const OTHER_PICTURE_ITEM_ID = 8;

/** An id no item has: created items get ids from 10000 to 99999 (`CatalogApiService.createItem`). */
const MISSING_ITEM_ID = 999_999_997;

/** Titles of the Catalog API's version refusals (its API versioning library's problem details). */
const UNSPECIFIED_VERSION = 'Unspecified API version';
const UNSUPPORTED_VERSION = 'Unsupported API version';

test.describe('Catalog API', { tag: '@catalog' }, () => {

  test.describe('GET /api/catalog/items', () => {
    test('Catalog - Item list is paginated with the documented shape', claims('CAT-READ-LIST-PAGINATED', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems();
      expect(result.pageIndex).toBe(0);
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.count).toBeGreaterThan(0);
      expect(result.data[0]).toMatchObject({ id: expect.any(Number), name: expect.any(String), price: expect.any(Number) });
    });

    test('Catalog - Item list filters by name prefix', claims('CAT-READ-FILTER-NAME-PREFIX', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems({ name: 'Adventurer' });
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(i => i.name.startsWith('Adventurer'))).toBe(true);
    });

    test('Catalog - Item list returns at most pageSize items', claims('CAT-READ-PAGE-SIZE', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems({ pageSize: 2 });
      expect(result.data.length).toBeLessThanOrEqual(2);
    });

    test('Catalog - Item list filters by type', claims('CAT-READ-FILTER-TYPE', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      const ids = types.slice(0, 2).map(t => Number(t.id));
      const result = await catalogApi.getItems({ type: ids });
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(i => ids.includes(Number(i.catalogTypeId)))).toBe(true);
    });

    test('Catalog - Item list accepts name, type and brand filters together', claims('CAT-READ-FILTER-COMBINED', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      const brands = await catalogApi.getBrands();
      const result = await catalogApi.getItems({
        name: '.NET',
        type: [Number(types[0]!.id)],
        brand: [Number(brands[0]!.id)],
      });
      expect(result).toMatchObject({ pageIndex: 0, data: expect.any(Array) });
    });

    test('Catalog - Item list filtered by two brands lists the items of either brand', claims('CAT-READ-FILTER-BRAND-ANY', 'api'), async ({ catalogApi, testData }) => {
      const { brands: [brand, otherBrand] } = await twoTypesAndBrands(catalogApi);
      const prefix = uniqueName('Trail Headlamp');
      const ofBrands = await Promise.all([brand, otherBrand].map(catalogBrandId => testData.catalogItems.create({ name: `${prefix} ${catalogBrandId}`, catalogBrandId })));
      // No brand given: the first brand, which is neither of the two.
      const ofThirdBrand = await testData.catalogItems.create({ name: `${prefix} default` });

      const result = await catalogApi.getItems({ name: prefix, brand: [brand, otherBrand], ...WHOLE_LIST });

      const ids = result.data.map(item => Number(item.id)).sort((a, b) => a - b);
      expect(ids, `items of brands ${brand} and ${otherBrand}, not ${ofThirdBrand.catalogBrandId}`).toEqual(ofBrands.map(item => item.id).sort((a, b) => a - b));
    });

    test('Catalog - Item list filtered by type and brand lists only items of both', claims('CAT-READ-FILTER-BRAND-AND-TYPE', 'api'), async ({ catalogApi, testData }) => {
      const { types: [type, otherType], brands: [brand, otherBrand] } = await twoTypesAndBrands(catalogApi);
      const prefix = uniqueName('Trail Headlamp');
      const match = await testData.catalogItems.create({ name: `${prefix} match`, catalogTypeId: type, catalogBrandId: brand });
      await Promise.all([
        testData.catalogItems.create({ name: `${prefix} other brand`, catalogTypeId: type, catalogBrandId: otherBrand }),
        testData.catalogItems.create({ name: `${prefix} other type`, catalogTypeId: otherType, catalogBrandId: brand }),
      ]);

      const result = await catalogApi.getItems({ name: prefix, type: [type], brand: [brand], ...WHOLE_LIST });

      expect(result.data.map(item => Number(item.id))).toEqual([match.id]);
    });

    test('Catalog - Item list pages through items in name order without repeating one', claims('CAT-READ-LIST-NAME-ORDER', 'api'), async ({ catalogApi, testData }) => {
      const prefix = uniqueName('Ridge Lantern');
      await Promise.all(['Delta', 'Alpha', 'Charlie'].map(model => testData.catalogItems.create({ name: `${prefix} ${model}` })));

      const pages = await Promise.all([0, 1, 2].map(pageIndex => catalogApi.getItems({ name: prefix, pageSize: 1, pageIndex })));

      const names = pages.flatMap(page => page.data.map(item => item.name));
      expect(names).toEqual([`${prefix} Alpha`, `${prefix} Charlie`, `${prefix} Delta`]);
    });

    test('Catalog - Item list page past the last one is empty and still gives the total count', claims('CAT-READ-LIST-PAST-LAST-PAGE', 'api'), async ({ catalogApi, testData }) => {
      const prefix = uniqueName('Ridge Lantern');
      await Promise.all(['Classic', 'Compact'].map(model => testData.catalogItems.create({ name: `${prefix} ${model}` })));

      // Two matching items fill page 0 of size 2, so page 1 is the first past the last.
      const result = await catalogApi.getItems({ name: prefix, pageSize: 2, pageIndex: 1 });

      expect(result.data).toEqual([]);
      expect(result.count, 'items whose names start with the prefix').toBe(2);
    });
  });

  test.describe('GET /api/catalog/items (v1)', () => {
    for (const filter of ['name', 'type', 'brand'] as const) {
      test(`Catalog - Item list (version 1.0) ignores a ${filter} filter and lists the whole catalog`, claims('CAT-READ-LIST-V1-NO-FILTERS', 'api'), async ({ catalogApi }) => {
        const { types: [type], brands: [brand] } = await twoTypesAndBrands(catalogApi);
        const filters: Record<typeof filter, GetItemsParams> = {
          name: { name: uniqueName('no-such-item') },
          type: { type: [type] },
          brand: { brand: [brand] },
        };

        // Other tests create and delete items meanwhile, so the two counts are read together and
        // read again until no change falls between them.
        await expect(async () => {
          const [filtered, catalog] = await Promise.all([
            catalogApi.getItemsV1({ ...filters[filter], pageSize: 1 }),
            catalogApi.getItemsV1({ pageSize: 1 }),
          ]);

          expect(filtered.count, 'count of the whole catalog').toBe(catalog.count);
        }).toPass({ timeout: 15_000 });
      });
    }
  });

  test.describe('API versions', () => {
    test('Catalog - Item list naming no API version returns 400', claims('CAT-VAL-API-VERSION-REQUIRED', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.callWithVersion('item list');

      expect(result).toEqual({ status: 400, title: UNSPECIFIED_VERSION });
    });

    test('Catalog - Item list asked for API version 3.0, which the API lacks, returns 400', claims('CAT-VAL-API-VERSION-REQUIRED', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.callWithVersion('item list', '3.0');

      expect(result).toEqual({ status: 400, title: UNSUPPORTED_VERSION });
    });

    for (const endpoint of ['lookup by name', 'lookup by type and brand', 'lookup by brand', 'relevance search in the address'] as const) {
      test(`Catalog - Version 1.0 ${endpoint} asked for version 2.0 returns 400`, claims('CAT-VAL-V1-ONLY-LOOKUPS', 'api'), async ({ catalogApi }) => {
        const result = await catalogApi.callWithVersion(endpoint, '2.0');

        expect(result).toEqual({ status: 400, title: UNSUPPORTED_VERSION });
      });
    }
  });

  test.describe('GET /api/catalog/items/withsemanticrelevance', () => {
    for (const version of ['1.0', '2.0'] as const) {
      test(`Catalog - Relevance search with no AI (version ${version}) returns a page of the items whose names start with the text`, claims('CAT-READ-SEMANTIC-NO-AI', 'api'), async ({ catalogApi, testData }) => {
        const prefix = uniqueName('Summit Lantern');
        const matching = await Promise.all(['Classic', 'Compact', 'Deluxe'].map(model => testData.catalogItems.create({ name: `${prefix} ${model}` })));
        const containsOnly = await testData.catalogItems.create({ name: `Spare ${prefix}` });

        const result = version === '1.0'
          ? await catalogApi.searchItemsV1(prefix, { pageSize: 2 })
          : await catalogApi.searchItems(prefix, { pageSize: 2 });

        expect(result.count, 'items whose names start with the text').toBe(matching.length);
        expect(result.data).toHaveLength(2);
        const matchingIds = matching.map(item => item.id);
        for (const item of result.data) expect(matchingIds).toContain(Number(item.id));
        expect(result.data.map(item => Number(item.id))).not.toContain(containsOnly.id);
      });
    }
  });

  test.describe('GET /api/catalog/items/by', () => {
    test('Catalog - Items by ids returns the requested items', claims('CAT-READ-BY-IDS', 'api'), async ({ catalogApi }) => {
      const items = await catalogApi.getItemsByIds([1, 2, 3]);
      expect(items.length).toBe(3);
      expect(items.map(i => Number(i.id)).sort()).toEqual([1, 2, 3]);
    });

    test('Catalog - Items by ids with no ids returns an empty list', claims('CAT-READ-BY-IDS-EMPTY', 'api'), async ({ catalogApi }) => {
      const items = await catalogApi.getItemsByIds([]);
      expect(items).toEqual([]);
    });
  });

  test.describe('GET /api/catalog/items/by/:name (v1)', () => {
    test('Catalog - Lookup by name returns a page of the items whose names start with it', claims('CAT-READ-BY-NAME', 'api'), async ({ catalogApi, testData }) => {
      const prefix = uniqueName('Summit Lantern');
      const matching = await Promise.all(['Classic', 'Compact', 'Deluxe'].map(model => testData.catalogItems.create({ name: `${prefix} ${model}` })));
      const containsOnly = await testData.catalogItems.create({ name: `Spare ${prefix}` });

      const result = await catalogApi.getItemsByName(prefix, { pageSize: 2 });

      expect(result.count, 'items whose names start with the prefix').toBe(matching.length);
      expect(result.data).toHaveLength(2);
      const matchingIds = matching.map(item => item.id);
      for (const item of result.data) expect(matchingIds).toContain(Number(item.id));
      expect(result.data.map(item => Number(item.id))).not.toContain(containsOnly.id);
    });

    test('Catalog - Lookup by a name no item starts with returns an empty page', claims('CAT-READ-BY-NAME-NONE', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItemsByName(uniqueName('no-such-item'));

      expect(result.count).toBe(0);
      expect(result.data).toEqual([]);
    });
  });

  test.describe('GET /api/catalog/items/type/:typeId/brand/:brandId (v1)', () => {
    test('Catalog - List by type and brand returns only items of that type and brand', claims('CAT-READ-BY-TYPE-AND-BRAND', 'api'), async ({ catalogApi, testData }) => {
      const { types: [type, otherType], brands: [brand, otherBrand] } = await twoTypesAndBrands(catalogApi);
      const match = await testData.catalogItems.create({ catalogTypeId: type, catalogBrandId: brand });
      const others = await Promise.all([
        testData.catalogItems.create({ catalogTypeId: type, catalogBrandId: otherBrand }),
        testData.catalogItems.create({ catalogTypeId: otherType, catalogBrandId: brand }),
      ]);

      const result = await catalogApi.getItemsByTypeAndBrand(type, brand, WHOLE_LIST);

      const ids = result.data.map(item => Number(item.id));
      expect(ids).toContain(match.id);
      for (const other of others) expect(ids).not.toContain(other.id);
      for (const item of result.data) expect(item).toMatchObject({ catalogTypeId: type, catalogBrandId: brand });
    });

    test('Catalog - List by type with no brand returns that type of every brand', claims('CAT-READ-BY-TYPE-ANY-BRAND', 'api'), async ({ catalogApi, testData }) => {
      const { types: [type], brands } = await twoTypesAndBrands(catalogApi);
      const created = await Promise.all(brands.map(brand => testData.catalogItems.create({ catalogTypeId: type, catalogBrandId: brand })));

      const result = await catalogApi.getItemsByTypeAndBrand(type, undefined, WHOLE_LIST);

      const ids = result.data.map(item => Number(item.id));
      for (const item of created) expect(ids, `item of brand ${item.catalogBrandId}`).toContain(item.id);
      for (const item of result.data) expect(item.catalogTypeId).toBe(type);
    });

    test('Catalog - List by a type no item has returns an empty page', claims('CAT-READ-BY-TYPE-UNKNOWN', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      const unknownType = Math.max(...types.map(type => Number(type.id))) + 1;
      const { brands: [brand] } = await twoTypesAndBrands(catalogApi);

      const result = await catalogApi.getItemsByTypeAndBrand(unknownType, brand);

      expect(result.count).toBe(0);
      expect(result.data).toEqual([]);
    });

    test('Catalog - List by a type that is not a number returns 400', claims('CAT-VAL-BY-TYPE-NOT-NUMBER', 'api'), async ({ catalogApi }) => {
      const { brands: [brand] } = await twoTypesAndBrands(catalogApi);

      const status = await catalogApi.getItemsByTypeAndBrandStatus('abc', brand);

      expect(status).toBe(400);
    });
  });

  test.describe('GET /api/catalog/items/type/all/brand/:brandId (v1)', () => {
    test("Catalog - List by brand returns only that brand's items, of every type", claims('CAT-READ-BY-BRAND', 'api'), async ({ catalogApi, testData }) => {
      const { types, brands: [brand, otherBrand] } = await twoTypesAndBrands(catalogApi);
      const ofBrand = await Promise.all(types.map(type => testData.catalogItems.create({ catalogTypeId: type, catalogBrandId: brand })));
      const ofOtherBrand = await testData.catalogItems.create({ catalogTypeId: types[0], catalogBrandId: otherBrand });

      const result = await catalogApi.getItemsByBrand(brand, WHOLE_LIST);

      const ids = result.data.map(item => Number(item.id));
      for (const item of ofBrand) expect(ids, `item of type ${item.catalogTypeId}`).toContain(item.id);
      expect(ids).not.toContain(ofOtherBrand.id);
      for (const item of result.data) expect(item.catalogBrandId).toBe(brand);
    });

    test('Catalog - List by brand with no brand returns the whole catalog', claims('CAT-READ-BY-BRAND-NONE-GIVEN', 'api'), async ({ catalogApi }) => {
      // Other tests create and delete items meanwhile, so the two counts are read together and
      // read again until no change falls between them.
      await expect(async () => {
        const [result, catalog] = await Promise.all([catalogApi.getItemsByBrand(undefined, { pageSize: 1 }), catalogApi.getItems({ pageSize: 1 })]);

        expect(result.count, 'count of the whole catalog').toBe(catalog.count);
      }).toPass({ timeout: 15_000 });
    });
  });

  // The counts cover the shared catalog, so these tests count within types and brands only seeded
  // items have (`seededTypesAndBrands`): other tests' items never change them.
  test.describe('GET /api/catalog/items/facets', () => {
    test('Catalog - Filter counts give each brand its number of items within the types asked for', claims('CAT-READ-FACETS-BRAND-COUNTS', 'api'), async ({ catalogApi }) => {
      const { types: [type] } = await seededTypesAndBrands(catalogApi);
      const listed = await itemCountsByBrand(catalogApi, [type.id]);

      const facets = await catalogApi.getFacets({ type: [type.id] });

      // A brand with no items in the type is left out of the counts.
      expect(byId(facets.brandCounts), `brand counts within type ${type.name}`).toEqual(byId(listed.filter(brand => brand.count > 0)));
    });

    test('Catalog - Filter counts give each type its number of items within the brands asked for', claims('CAT-READ-FACETS-TYPE-COUNTS', 'api'), async ({ catalogApi }) => {
      const { brands } = await seededTypesAndBrands(catalogApi);
      const brandIds = brands.map(brand => brand.id);
      const listed = await itemCountsByType(catalogApi, brandIds);

      const facets = await catalogApi.getFacets({ brand: brandIds });

      // A type with no items of the brands is left out of the counts.
      expect(byId(facets.typeCounts), `type counts within brands ${brands.map(brand => brand.name).join(', ')}`).toEqual(byId(listed.filter(type => type.count > 0)));
    });

    test('Catalog - Filter counts within a brand no item has give no type counts', claims('CAT-READ-FACETS-UNKNOWN-BRAND', 'api'), async ({ catalogApi }) => {
      const brands = await catalogApi.getBrands();
      const unknownBrand = Math.max(...brands.map(brand => Number(brand.id))) + 1;

      const facets = await catalogApi.getFacets({ brand: [unknownBrand] });

      expect(facets.typeCounts).toEqual([]);
    });

    test('Catalog - Filter brand total is the number of items of the types asked for, whatever brands are asked for', claims('CAT-READ-FACETS-TOTALS', 'api'), async ({ catalogApi }) => {
      const { types: [type], brands: [brand] } = await seededTypesAndBrands(catalogApi);
      const [ofType, ofTypeAndBrand] = await Promise.all([
        catalogApi.getItems({ type: [type.id], pageSize: 1 }),
        catalogApi.getItems({ type: [type.id], brand: [brand.id], pageSize: 1 }),
      ]);
      // Precondition: other brands have items of the type too, so a total narrowed by the brand would differ.
      expect(Number(ofTypeAndBrand.count), `items of type ${type.name} and brand ${brand.name}`).toBeLessThan(Number(ofType.count));

      const facets = await catalogApi.getFacets({ type: [type.id], brand: [brand.id] });

      expect(Number(facets.brandTotal), `items of type ${type.name}`).toBe(Number(ofType.count));
    });

    test('Catalog - Filter type total is the number of items of the brands asked for, whatever types are asked for', claims('CAT-READ-FACETS-TOTALS', 'api'), async ({ catalogApi }) => {
      const { types: [type], brands } = await seededTypesAndBrands(catalogApi);
      const brandIds = brands.map(brand => brand.id);
      const [ofBrands, ofBrandsAndType] = await Promise.all([
        catalogApi.getItems({ brand: brandIds, pageSize: 1 }),
        catalogApi.getItems({ brand: brandIds, type: [type.id], pageSize: 1 }),
      ]);
      // Precondition: the brands have items of other types too, so a total narrowed by the type would differ.
      expect(Number(ofBrandsAndType.count), `items of the brands and type ${type.name}`).toBeLessThan(Number(ofBrands.count));

      const facets = await catalogApi.getFacets({ type: [type.id], brand: brandIds });

      expect(Number(facets.typeTotal), `items of brands ${brands.map(brand => brand.name).join(', ')}`).toBe(Number(ofBrands.count));
    });

    test('Catalog - Filter brand total with no type asked for is the number of items in the catalog', claims('CAT-READ-FACETS-TOTALS', 'api'), async ({ catalogApi }) => {
      const { brands: [brand] } = await seededTypesAndBrands(catalogApi);

      // Other tests create and delete items meanwhile, so the two counts are read together and
      // read again until no change falls between them.
      await expect(async () => {
        const [facets, catalog] = await Promise.all([catalogApi.getFacets({ brand: [brand.id] }), catalogApi.getItems({ pageSize: 1 })]);

        expect(Number(facets.brandTotal), 'count of the whole catalog').toBe(Number(catalog.count));
      }).toPass({ timeout: 15_000 });
    });

    test('Catalog - Filter type total with no brand asked for is the number of items in the catalog', claims('CAT-READ-FACETS-TOTALS', 'api'), async ({ catalogApi }) => {
      const { types: [type] } = await seededTypesAndBrands(catalogApi);

      // As above: the counts are read again until no item another test creates or deletes falls between them.
      await expect(async () => {
        const [facets, catalog] = await Promise.all([catalogApi.getFacets({ type: [type.id] }), catalogApi.getItems({ pageSize: 1 })]);

        expect(Number(facets.typeTotal), 'count of the whole catalog').toBe(Number(catalog.count));
      }).toPass({ timeout: 15_000 });
    });
  });

  test.describe('GET /api/catalog/items/:id', () => {
    test('Catalog - Item by id returns that item', claims('CAT-READ-ITEM-BY-ID', 'api'), async ({ catalogApi }) => {
      const item = await catalogApi.getItem(1);
      expect(item.id).toBe(1);
      expect(item.name).toBeTruthy();
      expect(item.price).toBeGreaterThan(0);
    });
  });

  test.describe('GET /api/catalog/items/:id/pic', () => {
    test("Catalog - Item picture is returned as an image of its file's type", claims('CAT-READ-PICTURE', 'api'), async ({ catalogApi, testData }) => {
      // Two seeded items whose picture files differ: the test item names the first one's file.
      const [named, other] = await Promise.all([catalogApi.getItem(PICTURE_ITEM_ID), catalogApi.getItem(OTHER_PICTURE_ITEM_ID)]);
      const pictureFileName = named.pictureFileName ?? '';
      expect(pictureFileName, `precondition: seeded item ${PICTURE_ITEM_ID} names a .webp file`).toMatch(/\.webp$/);
      const item = await testData.catalogItems.create({ pictureFileName });

      const [picture, namedFile, otherFile] = await Promise.all([
        catalogApi.getItemPicture(item.id),
        catalogApi.getItemPicture(PICTURE_ITEM_ID),
        catalogApi.getItemPicture(OTHER_PICTURE_ITEM_ID),
      ]);

      expect(namedFile.status, `precondition: seeded item ${PICTURE_ITEM_ID}'s picture is served`).toBe(200);
      expect(otherFile.status, `precondition: seeded item ${OTHER_PICTURE_ITEM_ID}'s picture is served, so the comparison below is of two pictures`).toBe(200);
      expect(picture.status).toBe(200);
      expect(picture.contentType).toBe('image/webp');
      expect(picture.body.equals(namedFile.body), `bytes of ${pictureFileName}`).toBe(true);
      expect(picture.body.equals(otherFile.body), `bytes of another item's file, ${other.pictureFileName ?? 'none'}`).toBe(false);
    });

    test('Catalog - Picture of an item with no picture name returns 404', claims('CAT-VAL-PICTURE-NONE', 'api'), async ({ catalogApi, testData }) => {
      const item = await testData.catalogItems.create({ pictureFileName: undefined });

      const picture = await catalogApi.getItemPicture(item.id);

      expect(picture.status).toBe(404);
    });

    test("Catalog - Picture of an item whose picture file doesn't exist returns 404", claims('CAT-VAL-PICTURE-NONE', 'api'), async ({ catalogApi, testData }) => {
      const item = await testData.catalogItems.create({ pictureFileName: `${uniqueName('no-such-picture')}.webp` });

      const picture = await catalogApi.getItemPicture(item.id);

      expect(picture.status).toBe(404);
    });

    test("Catalog - Picture of an item that doesn't exist returns 404", claims('CAT-VAL-PICTURE-MISSING-ITEM', 'api'), async ({ catalogApi }) => {
      const picture = await catalogApi.getItemPicture(MISSING_ITEM_ID);

      expect(picture.status).toBe(404);
    });

    test('Catalog - Picture of an item whose picture name points outside the pictures folder returns 404 and no file', claims('CAT-VAL-PICTURE-OUTSIDE-FOLDER', 'api'), async ({ catalogApi, testData }) => {
      // The Catalog API's settings file sits one folder above its pictures (eShop's own test uses this name).
      const item = await testData.catalogItems.create({ pictureFileName: '../appsettings.json' });

      const picture = await catalogApi.getItemPicture(item.id);

      expect(picture.status).toBe(404);
      // 'ConnectionStrings' is a section of that settings file (src/Catalog.API/appsettings.json).
      expect(picture.body.toString('utf8'), 'body served').not.toContain('ConnectionStrings');
    });
  });

  test.describe('GET /api/catalog/catalogtypes and /catalogbrands', () => {
    test('Catalog - Type list is not empty', claims('CAT-READ-TYPES', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      expect(types.length).toBeGreaterThan(0);
      expect(types[0]).toMatchObject({ id: expect.any(Number), type: expect.any(String) });
    });

    test('Catalog - Brand list is not empty', claims('CAT-READ-BRANDS', 'api'), async ({ catalogApi }) => {
      const brands = await catalogApi.getBrands();
      expect(brands.length).toBeGreaterThan(0);
      expect(brands[0]).toMatchObject({ id: expect.any(Number), brand: expect.any(String) });
    });

    test('Catalog - Type list is in alphabetical order', claims('CAT-UI-FILTER-ORDER', 'api'), async ({ catalogApi }) => {
      const types = (await catalogApi.getTypes()).map(type => type.type);

      expect(types).toEqual([...types].sort(nameOrder));
    });

    test('Catalog - Brand list is in alphabetical order', claims('CAT-UI-FILTER-ORDER', 'api'), async ({ catalogApi }) => {
      const brands = (await catalogApi.getBrands()).map(brand => brand.brand);

      expect(brands).toEqual([...brands].sort(nameOrder));
    });
  });

  test.describe('POST, PUT and DELETE /api/catalog/items', () => {
    test('Catalog - Creating an item returns a positive integer id', claims('CAT-WRITE-CREATE', 'api'), async ({ testData }) => {
      const created = await testData.catalogItems.create();

      expect(created.id).toBeGreaterThan(0);
    });

    test('Catalog - Created item can be fetched by id', claims('CAT-WRITE-CREATE', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();

      const item = await catalogApi.getItem(created.id);

      expect(item.name).toBe(created.name);
      expect(item.price).toBe(created.price);
    });

    test('Catalog - Updating an item changes the given field', claims('CAT-WRITE-UPDATE-PRICE', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();

      await catalogApi.updateItem(created.id, { price: 19.99 });

      const updated = await catalogApi.getItem(created.id);
      expect(updated.price).toBe(19.99);
    });

    test("Catalog - Updating an item at its own address (version 2.0) changes the price it's fetched with", claims('CAT-WRITE-UPDATE-V2', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create({ price: 14.25 });

      await catalogApi.updateItem(created.id, { price: 21.75 }, '2.0');

      const updated = await catalogApi.getItem(created.id);
      expect(updated.price).toBe(21.75);
    });

    for (const version of ['1.0', '2.0'] as const) {
      test(`Catalog - Updating an item's stock without its price (version ${version}) saves the new stock`, claims('CAT-WRITE-UPDATE-KEEPS-PRICE', 'api'), async ({ catalogApi, testData }) => {
        const created = await testData.catalogItems.create({ price: 14.25, availableStock: 10 });

        await catalogApi.updateItem(created.id, { availableStock: 37 }, version);

        const updated = await catalogApi.getItem(created.id);
        expect(updated.availableStock).toBe(37);
        expect(updated.price, 'price left as it was').toBe(created.price);
      });
    }

    test('Catalog - Updating an item keeps fields the patch leaves undefined', async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();
      const patch = { description: 'explicit-patch-only', price: undefined } as Partial<NewCatalogItem>;

      await catalogApi.updateItem(created.id, patch);

      const after = await catalogApi.getItem(created.id);
      expect(Number(after.price)).toBe(created.price);
    });

    test('Catalog - Deleting an item removes it', claims('CAT-WRITE-DELETE', 'api'), async ({ catalogApi }) => {
      const { id } = await createCatalogItem(catalogApi);

      await catalogApi.deleteItem(id);

      await expect(catalogApi.getItem(id)).rejects.toThrow(/-> 404/);
    });
  });

  test.describe('DELETE edge cases', () => {
    test('Catalog - Deleting a missing item fails', async ({ catalogApi }) => {
      await expect(catalogApi.deleteItem(999999999)).rejects.toThrow();
    });
  });

});

/** Alphabetical order of names, ignoring case and accents: the same order as `nameOrder` in tests/ui/catalog.ui.spec.ts. */
const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

/** Ids and counts as numbers, in id order, so two lists of counts compare whatever their order. */
function byId(counts: { id?: number | string; count: number | string }[]): { id: number; count: number }[] {
  return counts.map(({ id, count }) => ({ id: Number(id), count: Number(count) })).sort((a, b) => a.id - b.id);
}
