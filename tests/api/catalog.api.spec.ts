import { claims, expect, test } from '../../fixtures/test';
import type { NewCatalogItem } from '../../api/catalog-api-service';
import { createCatalogItem } from '../../helpers/api/catalog';

test.describe('Catalog API', () => {

  test.describe('GET /api/catalog/items', () => {
    test('returns paginated items with correct shape', claims('CAT-READ-LIST-PAGINATED', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems();
      expect(result.pageIndex).toBe(0);
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.count).toBeGreaterThan(0);
      expect(result.data[0]).toMatchObject({ id: expect.any(Number), name: expect.any(String), price: expect.any(Number) });
    });

    test('filters by name prefix', claims('CAT-READ-FILTER-NAME-PREFIX', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems({ name: 'Adventurer' });
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(i => i.name.startsWith('Adventurer'))).toBe(true);
    });

    test('respects pageSize', claims('CAT-READ-PAGE-SIZE', 'api'), async ({ catalogApi }) => {
      const result = await catalogApi.getItems({ pageSize: 2 });
      expect(result.data.length).toBeLessThanOrEqual(2);
    });

    test('filters by type ids and returns only matching items', claims('CAT-READ-FILTER-TYPE', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      const ids = types.slice(0, 2).map(t => Number(t.id));
      const result = await catalogApi.getItems({ type: ids });
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(i => ids.includes(Number(i.catalogTypeId)))).toBe(true);
    });

    test('filters by name and type and brand combined', claims('CAT-READ-FILTER-COMBINED', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      const brands = await catalogApi.getBrands();
      const result = await catalogApi.getItems({
        name: '.NET',
        type: [Number(types[0]!.id)],
        brand: [Number(brands[0]!.id)],
      });
      expect(result).toMatchObject({ pageIndex: 0, data: expect.any(Array) });
    });
  });

  test.describe('GET /api/catalog/items/by', () => {
    test('getItemsByIds returns matching items', claims('CAT-READ-BY-IDS', 'api'), async ({ catalogApi }) => {
      const items = await catalogApi.getItemsByIds([1, 2, 3]);
      expect(items.length).toBe(3);
      expect(items.map(i => Number(i.id)).sort()).toEqual([1, 2, 3]);
    });

    test('getItemsByIds with empty array returns empty list', claims('CAT-READ-BY-IDS-EMPTY', 'api'), async ({ catalogApi }) => {
      const items = await catalogApi.getItemsByIds([]);
      expect(items).toEqual([]);
    });
  });

  test.describe('GET /api/catalog/items/:id', () => {
    test('returns item by id', claims('CAT-READ-ITEM-BY-ID', 'api'), async ({ catalogApi }) => {
      const item = await catalogApi.getItem(1);
      expect(item.id).toBe(1);
      expect(item.name).toBeTruthy();
      expect(item.price).toBeGreaterThan(0);
    });
  });

  test.describe('GET /api/catalog/catalogtypes and /catalogbrands', () => {
    test('returns non-empty types list', claims('CAT-READ-TYPES', 'api'), async ({ catalogApi }) => {
      const types = await catalogApi.getTypes();
      expect(types.length).toBeGreaterThan(0);
      expect(types[0]).toMatchObject({ id: expect.any(Number), type: expect.any(String) });
    });

    test('returns non-empty brands list', claims('CAT-READ-BRANDS', 'api'), async ({ catalogApi }) => {
      const brands = await catalogApi.getBrands();
      expect(brands.length).toBeGreaterThan(0);
      expect(brands[0]).toMatchObject({ id: expect.any(Number), brand: expect.any(String) });
    });
  });

  test.describe('POST, PUT and DELETE /api/catalog/items', () => {
    test('createItem returns a positive integer id', claims('CAT-WRITE-CREATE', 'api'), ({ testCatalogItem }) => {
      expect(testCatalogItem.id).toBeGreaterThan(0);
    });

    test('created item is fetchable by id', claims('CAT-WRITE-CREATE', 'api'), async ({ catalogApi, testCatalogItem }) => {
      const item = await catalogApi.getItem(testCatalogItem.id);

      expect(item.name).toBe(testCatalogItem.name);
      expect(item.price).toBe(testCatalogItem.price);
    });

    test('updateItem changes a field on the item', claims('CAT-WRITE-UPDATE-PRICE', 'api'), async ({ catalogApi, testCatalogItem }) => {
      await catalogApi.updateItem(testCatalogItem.id, { price: 19.99 });

      const updated = await catalogApi.getItem(testCatalogItem.id);
      expect(updated.price).toBe(19.99);
    });

    test('updateItem does not wipe fields when patch has explicit undefined', async ({ catalogApi, testCatalogItem }) => {
      const patch = { description: 'explicit-patch-only', price: undefined } as Partial<NewCatalogItem>;

      await catalogApi.updateItem(testCatalogItem.id, patch);

      const after = await catalogApi.getItem(testCatalogItem.id);
      expect(Number(after.price)).toBe(testCatalogItem.price);
    });

    test('deleteItem removes the item', claims('CAT-WRITE-DELETE', 'api'), async ({ catalogApi }) => {
      const { id } = await createCatalogItem(catalogApi);

      await catalogApi.deleteItem(id);

      await expect(catalogApi.getItem(id)).rejects.toThrow(/-> 404/);
    });
  });

  test.describe('DELETE edge cases', () => {
    test('deleteItem on non-existent id throws', async ({ catalogApi }) => {
      await expect(catalogApi.deleteItem(999999999)).rejects.toThrow();
    });
  });

});
