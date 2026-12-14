import { claims, expect, knownBug, test } from '../../fixtures/test';
import { ContractError, ContractValidator, type OpenApiDocument } from '../../api/contract';
import catalogV1 from '../../api/generated/catalog.v1.openapi.json';
import { createCatalogItem } from '../../helpers/api/catalog';

// CatalogApiService validates every response against eShop's OpenAPI document, so each call below
// fails with a ContractError if the response breaks the contract.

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
});
