import type { CatalogApiService, CatalogItem, NewCatalogItem } from '../../api/catalog-api-service';
import { uniqueName } from '../setup/unique';

/** A catalog item this test created, with the id eShop assigned to it. */
export interface CreatedCatalogItem extends NewCatalogItem {
  id: number;
}

/**
 * Builds a valid new catalog item with a unique name, using the first existing type and brand.
 * Pass `overrides` for the fields a test cares about, never the types and brands
 * `seededTypesAndBrands` reserves for tests that read the shared catalog.
 */
export async function buildCatalogItem(
  catalog: CatalogApiService,
  overrides: Partial<NewCatalogItem> = {},
): Promise<NewCatalogItem> {
  const [type] = await catalog.getTypes();
  const [brand] = await catalog.getBrands();
  if (!type || !brand) throw new Error('buildCatalogItem: eShop has no catalog types or brands');

  return {
    name: uniqueName('test-item'),
    description: 'Created by automated test',
    price: 9.99,
    catalogTypeId: Number(type.id),
    catalogBrandId: Number(brand.id),
    availableStock: 10,
    restockThreshold: 2,
    maxStockThreshold: 50,
    ...overrides,
  };
}

/** Creates a catalog item through the API and returns it with its id. */
export async function createCatalogItem(
  catalog: CatalogApiService,
  overrides: Partial<NewCatalogItem> = {},
): Promise<CreatedCatalogItem> {
  const item = await buildCatalogItem(catalog, overrides);
  const id = await catalog.createItem(item);
  return { ...item, id };
}

/** Ids of two catalog types and two catalog brands. */
export interface TwoTypesAndBrands {
  types: [number, number];
  brands: [number, number];
}

/**
 * Two types and two brands for a test that creates items to tell them apart, or that only needs
 * an existing type and brand to filter by. They are the last two of each list (sorted by name),
 * so they aren't the first type and brand `buildCatalogItem` gives other tests' items by default,
 * and their lists stay short. They never overlap the second and third, which
 * `seededTypesAndBrands` reserves for tests that read the shared catalog.
 */
export async function twoTypesAndBrands(catalog: CatalogApiService): Promise<TwoTypesAndBrands> {
  const [types, brands] = await Promise.all([catalog.getTypes(), catalog.getBrands()]);
  const [typeA, typeB] = types.slice(-2).map(type => Number(type.id));
  const [brandA, brandB] = brands.slice(-2).map(brand => Number(brand.id));
  if (typeA === undefined || typeB === undefined || brandA === undefined || brandB === undefined) {
    throw new Error('twoTypesAndBrands: eShop needs at least two catalog types and two brands');
  }
  return { types: [typeA, typeB], brands: [brandA, brandB] };
}

/** A catalog type or brand: its id and the name the catalog's filters show. */
export interface NamedId {
  id: number;
  name: string;
}

/** Two catalog types and two catalog brands, with their names. */
export interface SeededTypesAndBrands {
  types: [NamedId, NamedId];
  brands: [NamedId, NamedId];
}

/**
 * Two types and two brands only eShop's seeded items have, for a test that reads counts or result
 * pages of the shared catalog while other tests create and delete items. They are the second and
 * third of each list (sorted by name): tests' items get the first type and brand by default
 * (`buildCatalogItem`), and tests that pick their own take the last ones (`twoTypesAndBrands`).
 * A test that creates items never uses these.
 */
export async function seededTypesAndBrands(catalog: CatalogApiService): Promise<SeededTypesAndBrands> {
  const [types, brands] = await Promise.all([catalog.getTypes(), catalog.getBrands()]);
  const [typeA, typeB] = types.slice(1, 3).map(type => ({ id: Number(type.id), name: type.type }));
  const [brandA, brandB] = brands.slice(1, 3).map(brand => ({ id: Number(brand.id), name: brand.brand }));
  // Five of each keeps these two clear of the first one and the last two.
  if (types.length < 5 || brands.length < 5 || !typeA || !typeB || !brandA || !brandB) {
    throw new Error('seededTypesAndBrands: eShop needs at least five catalog types and five brands');
  }
  return { types: [typeA, typeB], brands: [brandA, brandB] };
}

/**
 * A type and a brand, of those `seededTypesAndBrands` gives, that share no product, so filtering by
 * both stays empty while other tests create items.
 */
export async function typeAndBrandWithNoProducts(catalog: CatalogApiService): Promise<{ type: NamedId; brand: NamedId }> {
  return typeAndBrandSharing(catalog, 0);
}

/**
 * A type and a brand, of those `seededTypesAndBrands` gives, that share exactly one product, so
 * filtering by both lists that product alone while other tests create items.
 */
export async function typeAndBrandWithOneProduct(catalog: CatalogApiService): Promise<{ type: NamedId; brand: NamedId }> {
  return typeAndBrandSharing(catalog, 1);
}

/** The first pair of the seeded types and brands that share exactly `count` products. */
async function typeAndBrandSharing(catalog: CatalogApiService, count: number): Promise<{ type: NamedId; brand: NamedId }> {
  const { types, brands } = await seededTypesAndBrands(catalog);
  const pairs = types.flatMap(type => brands.map(brand => ({ type, brand })));
  const counts = await Promise.all(
    pairs.map(({ type, brand }) => catalog.getItems({ type: [type.id], brand: [brand.id], pageSize: 1 })),
  );
  const pair = pairs.find((_, index) => Number(counts[index]?.count) === count);
  if (!pair) throw new Error(`No seeded type and brand share exactly ${count} products; is eShop seeded?`);
  return pair;
}

/** How many items of a type or brand the item list has. */
export interface ItemCount extends NamedId {
  count: number;
}

/**
 * Every brand, with the number of items of that brand among the types given, counted by the
 * version 2.0 item list (one filtered request per brand).
 */
export async function itemCountsByBrand(catalog: CatalogApiService, types: number[]): Promise<ItemCount[]> {
  const brands = await catalog.getBrands();
  return Promise.all(brands.map(async brand => {
    const { count } = await catalog.getItems({ type: types, brand: [Number(brand.id)], pageSize: 1 });
    return { id: Number(brand.id), name: brand.brand, count: Number(count) };
  }));
}

/**
 * Every type, with the number of items of that type among the brands given, counted by the
 * version 2.0 item list (one filtered request per type).
 */
export async function itemCountsByType(catalog: CatalogApiService, brands: number[]): Promise<ItemCount[]> {
  const types = await catalog.getTypes();
  return Promise.all(types.map(async type => {
    const { count } = await catalog.getItems({ type: [Number(type.id)], brand: brands, pageSize: 1 });
    return { id: Number(type.id), name: type.type, count: Number(count) };
  }));
}

/**
 * A catalog item eShop seeded, for a test that only looks at an item and changes nothing (seeded
 * data is read-only). It takes the lowest id on a page of 100: seeded items are created first, so
 * they have the lowest ids, while an item another test created could be deleted mid-test.
 */
export async function findSeededCatalogItem(catalog: CatalogApiService): Promise<CatalogItem & { id: number }> {
  const { data } = await catalog.getItems({ pageSize: 100 });
  const items = data.map((item) => ({ ...item, id: Number(item.id) })).filter((item) => Number.isInteger(item.id));
  const [seeded] = items.sort((a, b) => a.id - b.id);
  if (!seeded) throw new Error('The catalog has no items with an id: is eShop seeded?');
  return seeded;
}
