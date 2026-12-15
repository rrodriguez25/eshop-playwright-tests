import { claims, expect, knownBug, test } from '../../fixtures/test';
import { ContractError, ContractValidator, type OpenApiDocument } from '../../api/contract';
import catalogV1 from '../../api/generated/catalog.v1.openapi.json';
import { buildCatalogItem, createCatalogItem } from '../../helpers/api/catalog';

// CatalogApiService validates every response against eShop's OpenAPI document, so each call below
// fails with a ContractError if the response breaks the contract.

/** An id no item has: created items get ids from 10000 to 99999 (`CatalogApiService.createItem`). */
const MISSING_ITEM_ID = 999_999_996;

test.describe('Catalog API contract', { tag: ['@catalog', '@api-contract'] }, () => {
  test.describe('success responses', () => {
    test('Catalog - GET /items (v2) response matches the contract', async ({ catalogApi }) => {
      const page = await catalogApi.getItems({ pageSize: 5 });

      expect(page.data.length).toBeGreaterThan(0);
    });

    test('Catalog - GET /items/{id} response matches the contract', claims('CAT-READ-ITEM-BY-ID', 'api'), async ({ catalogApi }) => {
      const item = await catalogApi.getItem(1);

      expect(item.id).toBe(1);
    });

    test('Catalog - GET /items/by response matches the contract', async ({ catalogApi }) => {
      const items = await catalogApi.getItemsByIds([1, 2]);

      expect(items).toHaveLength(2);
    });

    test('Catalog - GET /catalogtypes response matches the contract', claims('CAT-READ-TYPES', 'api'), async ({ catalogApi }) => {
      expect((await catalogApi.getTypes()).length).toBeGreaterThan(0);
    });

    test('Catalog - GET /catalogbrands response matches the contract', claims('CAT-READ-BRANDS', 'api'), async ({ catalogApi }) => {
      expect((await catalogApi.getBrands()).length).toBeGreaterThan(0);
    });

    test('Catalog - POST, PUT and DELETE /items responses match the contract', claims('CAT-WRITE-DELETE', 'api'), async ({ catalogApi }) => {
      const { id } = await createCatalogItem(catalogApi);

      await catalogApi.updateItem(id, { price: 12.5 });
      await catalogApi.deleteItem(id);

      await expect(catalogApi.getItem(id)).rejects.toThrow(/-> 404/);
    });
  });

  test.describe('error responses', () => {
    for (const [field, page] of [['page size', { pageSize: -1 }], ['page index', { pageIndex: -1 }]] as const) {
      test(`Catalog - GET /items (v2) with a negative ${field} returns the documented 400`, claims('CAT-VAL-LIST-NEGATIVE-PAGE', 'api'), async ({ catalogApi }) => {
        // Known bug: a negative page size or index fails in the database and returns an undocumented 500.
        await knownBug('issue-2026-12-15-41111', async () => {
          const status = await catalogApi.getItemsStatus(page);

          expect(status).toBe(400);
        });
      });
    }

    test('Catalog - GET /items/withsemanticrelevance (v2) with no search text returns the documented 400', claims('CAT-VAL-SEMANTIC-NO-TEXT', 'api'), async ({ catalogApi }) => {
      const status = await catalogApi.searchItemsStatus();

      expect(status).toBe(400);
    });

    test('Catalog - GET /items/withsemanticrelevance (v2) with empty search text returns the documented 400', claims('CAT-VAL-SEMANTIC-EMPTY-TEXT', 'api'), async ({ catalogApi }) => {
      const status = await catalogApi.searchItemsStatus('');

      // Known bug: empty search text answers 200 with the whole catalog.
      await knownBug('issue-2026-12-15-36587', async () => {
        expect(status).toBe(400);
      });
    });

    test('Catalog - GET /items/{id} with an invalid id returns the documented 400', claims('CAT-VAL-ITEM-ID-INVALID', 'api'), async ({ catalogApi }) => {
      await expect(catalogApi.getItem(0)).rejects.toThrow('GET /api/catalog/items/0 -> 400');
    });

    test('Catalog - GET /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-ITEM-MISSING', 'api'), async ({ catalogApi }) => {
      await expect(catalogApi.getItem(999_999_999)).rejects.toThrow('GET /api/catalog/items/999999999 -> 404');
    });

    test('Catalog - DELETE /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-DELETE-MISSING', 'api'), async ({ catalogApi }) => {
      await expect(catalogApi.deleteItem(999_999_999)).rejects.toThrow('DELETE /api/catalog/items/999999999 -> 404');
    });

    test('Catalog - POST /items without a name returns the documented 400', claims('CAT-VAL-CREATE-NO-NAME', 'api'), async ({ catalogApi }) => {
      // Known bug: a missing name fails in the database and returns an undocumented 500.
      await knownBug('issue-2026-11-25-35712', async () => {
        await expect(catalogApi.createItem({ name: undefined } as never, 1)).rejects.toThrow('POST /api/catalog/items -> 400');
      });
    });

    test("Catalog - PUT /items (v1) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
      const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };

      const result = await catalogApi.updateItemV1Status(item);

      expect(result.status).toBe(404);
      await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
    });

    test("Catalog - PUT /items/{id} (v2) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
      const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };

      const result = await catalogApi.updateItemV2Status(MISSING_ITEM_ID, item);

      expect(result.status).toBe(404);
      await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
    });

    test('Catalog - PUT /items/{id} with no body returns the documented 400', claims('CAT-VAL-UPDATE-NO-BODY', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();

      const result = await catalogApi.updateItemV2Status(created.id);

      expect(result.status).toBe(400);
    });

    test('Catalog - PUT /items/{id} whose body names another id returns the documented 400 and leaves the item unchanged', claims('CAT-VAL-UPDATE-ID-MISMATCH', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create({ price: 14.25 });
      const body = { ...(await catalogApi.getItem(created.id)), id: MISSING_ITEM_ID, price: 21.75 };

      // Known bug: a different id in the body fails in the database and returns an undocumented 500.
      await knownBug('issue-2026-12-15-69009', async () => {
        const result = await catalogApi.updateItemV2Status(created.id, body);

        expect(result.status).toBe(400);
        expect((await catalogApi.getItem(created.id)).price, 'price left as it was').toBe(created.price);
      });
    });

    test('Catalog - PUT /items/{id} without a name returns the documented 400 and the item keeps its name', claims('CAT-VAL-UPDATE-NO-NAME', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();
      const { name: _name, ...withoutName } = await catalogApi.getItem(created.id);

      // Known bug: an update without a name fails in the database and returns an undocumented 500.
      await knownBug('issue-2026-12-15-39459', async () => {
        const result = await catalogApi.updateItemV2Status(created.id, withoutName);

        expect(result.status).toBe(400);
        expect((await catalogApi.getItem(created.id)).name).toBe(created.name);
      });
    });

    test('Catalog - PUT /items (v1) without an item id returns the documented 400 asking for the id', claims('CAT-VAL-UPDATE-V1-NO-ID', 'api'), async ({ catalogApi, testData }) => {
      const created = await testData.catalogItems.create();
      const { id: _id, ...withoutId } = await catalogApi.getItem(created.id);

      const result = await catalogApi.updateItemV1Status(withoutId);

      // Known bug: the id defaults to 0, so the update answers 404 'Item with id 0 not found.'.
      await knownBug('issue-2026-12-15-69106', async () => {
        expect(result).toEqual({ status: 400, detail: 'Item id must be provided in the request body.' });
      });
    });
  });
});

test.describe('Contract validator', { tag: ['@suite', '@api-contract'] }, () => {
  const validator = new ContractValidator('catalog-v1', catalogV1 as unknown as OpenApiDocument);
  const getItem = { method: 'get', path: '/api/catalog/items/{id}' } as const;
  const validItem = {
    id: 1, name: 'Item', description: null, price: 9.99, pictureFileName: null,
    catalogTypeId: 1, catalogType: null, catalogBrandId: 1, catalogBrand: null,
    availableStock: 1, restockThreshold: 0, maxStockThreshold: 10, onReorder: false,
  };
  const check = (status: number, body: unknown, contentType = 'application/json; charset=utf-8') =>
    () => validator.check(getItem, status, contentType, typeof body === 'string' ? body : JSON.stringify(body));

  test('Contract validator - Accepts a response that matches the contract', () => {
    expect(check(200, validItem)).not.toThrow();
  });

  test('Contract validator - Rejects a missing non-nullable property', () => {
    const { price: _price, ...withoutPrice } = validItem;

    expect(check(200, withoutPrice)).toThrow(ContractError);
    expect(check(200, withoutPrice)).toThrow("must have required property 'price'");
  });

  test('Contract validator - Rejects a number sent as a string', () => {
    expect(check(200, { ...validItem, price: '9.99' })).toThrow('/price must be number');
  });

  test('Contract validator - Rejects an int32 value out of range', () => {
    expect(check(200, { ...validItem, id: 2 ** 31 })).toThrow('/id must match format "int32"');
  });

  test("Contract validator - Rejects a status the contract doesn't document", () => {
    expect(check(500, {})).toThrow('status is not in the contract');
  });

  test('Contract validator - Accepts a problem details body on an error documented without one', () => {
    const problem = { type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5', title: 'Not Found', status: 404, traceId: '00-1' };

    expect(check(404, problem, 'application/problem+json')).not.toThrow();
  });

  test('Contract validator - Rejects a malformed problem details body', () => {
    expect(check(404, { title: 'Not Found', status: 500 }, 'application/problem+json')).toThrow('reports status 500');
    expect(check(404, { title: 42 }, 'application/problem+json')).toThrow('/title must be string');
  });

  test('Contract validator - Rejects any other body where the contract documents none', () => {
    expect(check(404, { error: 'missing' })).toThrow('the contract documents none');
  });

  test('Contract validator - Rejects an undocumented content type', () => {
    expect(check(200, validItem, 'text/html')).toThrow('content type "text/html" is not in the contract');
  });

  test('Contract validator - Accepts a binary body under a documented image content type', () => {
    const getPicture = { method: 'get', path: '/api/catalog/items/{id}/pic' } as const;

    expect(() => validator.check(getPicture, 200, 'image/webp', 'RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')).not.toThrow();
  });
});
