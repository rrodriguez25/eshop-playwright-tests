# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/catalog-contract.api.spec.ts >> Catalog API contract >> error responses >> Catalog - POST /items without a name returns the documented 400
- Location: tests/api/catalog-contract.api.spec.ts:86:5

# Error details

```
Error: expect(received).rejects.toThrow(expected)

Expected substring: "POST /api/catalog/items -> 400"
Received message:   "POST /api/catalog/items -> 500 (catalog-v1): status is not in the contract (documented: 201, 400)"

      71 |     const documented = responses[String(status)];
      72 |     if (!documented) {
    > 73 |       throw new ContractError(`${where}: status is not in the contract (documented: ${Object.keys(responses).join(', ')})`);
         |             ^
      74 |     }
      75 |
      76 |     const mediaType = (contentType ?? '').split(';')[0]!.trim().toLowerCase();

      at ContractValidator.check (api/contract.ts:73:13)
      at ContractValidator.validate (api/contract.ts:62:10)
      at CatalogApiService.createItem (api/catalog-api-service.ts:253:7)
      at tests/api/catalog-contract.api.spec.ts:89:9
      at test-tooling/bugs/known-bug.ts:37:9
      at TestStepInfoImpl._runStepBody (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1315:14)
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2495:20
      at raceAgainstDeadline (node_modules/.pnpm/playwright-core@1.65.1/node_modules/playwright-core/lib/coreBundle.js:4979:10)
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2493:19
      at _TestTypeImpl._step (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2490:12)
      at test-tooling/bugs/known-bug.ts:33:5
      at tests/api/catalog-contract.api.spec.ts:88:7
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1646:9
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1135:11
      at TimeoutManager.withRunnable (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:403:14)
      at TestInfoImpl._runWithTimeout (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1133:7)
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1644:7
      at WorkerMain._runTest (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1617:5)
      at WorkerMain.runTestGroup (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1519:9)
      at process.<anonymous> (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2033:25)
```

# Test source

```ts
  1   | import { claims, expect, knownBug, test } from '../../fixtures/test';
  2   | import { ContractError, ContractValidator, type OpenApiDocument } from '../../api/contract';
  3   | import catalogV1 from '../../api/generated/catalog.v1.openapi.json';
  4   | import { buildCatalogItem, createCatalogItem } from '../../helpers/api/catalog';
  5   | 
  6   | // CatalogApiService validates every response against eShop's OpenAPI document, so each call below
  7   | // fails with a ContractError if the response breaks the contract.
  8   | 
  9   | /** An id no item has: created items get ids from 10000 to 99999 (`CatalogApiService.createItem`). */
  10  | const MISSING_ITEM_ID = 999_999_996;
  11  | 
  12  | test.describe('Catalog API contract', { tag: ['@catalog', '@api-contract'] }, () => {
  13  |   test.describe('success responses', () => {
  14  |     test('Catalog - GET /items (v2) response matches the contract', async ({ catalogApi }) => {
  15  |       const page = await catalogApi.getItems({ pageSize: 5 });
  16  | 
  17  |       expect(page.data.length).toBeGreaterThan(0);
  18  |     });
  19  | 
  20  |     test('Catalog - GET /items/{id} response matches the contract', claims('CAT-READ-ITEM-BY-ID', 'api'), async ({ catalogApi }) => {
  21  |       const item = await catalogApi.getItem(1);
  22  | 
  23  |       expect(item.id).toBe(1);
  24  |     });
  25  | 
  26  |     test('Catalog - GET /items/by response matches the contract', async ({ catalogApi }) => {
  27  |       const items = await catalogApi.getItemsByIds([1, 2]);
  28  | 
  29  |       expect(items).toHaveLength(2);
  30  |     });
  31  | 
  32  |     test('Catalog - GET /catalogtypes response matches the contract', claims('CAT-READ-TYPES', 'api'), async ({ catalogApi }) => {
  33  |       expect((await catalogApi.getTypes()).length).toBeGreaterThan(0);
  34  |     });
  35  | 
  36  |     test('Catalog - GET /catalogbrands response matches the contract', claims('CAT-READ-BRANDS', 'api'), async ({ catalogApi }) => {
  37  |       expect((await catalogApi.getBrands()).length).toBeGreaterThan(0);
  38  |     });
  39  | 
  40  |     test('Catalog - POST, PUT and DELETE /items responses match the contract', claims('CAT-WRITE-DELETE', 'api'), async ({ catalogApi }) => {
  41  |       const { id } = await createCatalogItem(catalogApi);
  42  | 
  43  |       await catalogApi.updateItem(id, { price: 12.5 });
  44  |       await catalogApi.deleteItem(id);
  45  | 
  46  |       await expect(catalogApi.getItem(id)).rejects.toThrow(/-> 404/);
  47  |     });
  48  |   });
  49  | 
  50  |   test.describe('error responses', () => {
  51  |     for (const [field, page] of [['page size', { pageSize: -1 }], ['page index', { pageIndex: -1 }]] as const) {
  52  |       test(`Catalog - GET /items (v2) with a negative ${field} returns the documented 400`, claims('CAT-VAL-LIST-NEGATIVE-PAGE', 'api'), async ({ catalogApi }) => {
  53  |         const status = await catalogApi.getItemsStatus(page);
  54  | 
  55  |         expect(status).toBe(400);
  56  |       });
  57  |     }
  58  | 
  59  |     test('Catalog - GET /items/withsemanticrelevance (v2) with no search text returns the documented 400', claims('CAT-VAL-SEMANTIC-NO-TEXT', 'api'), async ({ catalogApi }) => {
  60  |       const status = await catalogApi.searchItemsStatus();
  61  | 
  62  |       expect(status).toBe(400);
  63  |     });
  64  | 
  65  |     test('Catalog - GET /items/withsemanticrelevance (v2) with empty search text returns the documented 400', claims('CAT-VAL-SEMANTIC-EMPTY-TEXT', 'api'), async ({ catalogApi }) => {
  66  |       const status = await catalogApi.searchItemsStatus('');
  67  | 
  68  |       // Known bug: empty search text answers 200 with the whole catalog.
  69  |       await knownBug('issue-2026-12-15-36587', async () => {
  70  |         expect(status).toBe(400);
  71  |       });
  72  |     });
  73  | 
  74  |     test('Catalog - GET /items/{id} with an invalid id returns the documented 400', claims('CAT-VAL-ITEM-ID-INVALID', 'api'), async ({ catalogApi }) => {
  75  |       await expect(catalogApi.getItem(0)).rejects.toThrow('GET /api/catalog/items/0 -> 400');
  76  |     });
  77  | 
  78  |     test('Catalog - GET /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-ITEM-MISSING', 'api'), async ({ catalogApi }) => {
  79  |       await expect(catalogApi.getItem(999_999_999)).rejects.toThrow('GET /api/catalog/items/999999999 -> 404');
  80  |     });
  81  | 
  82  |     test('Catalog - DELETE /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-DELETE-MISSING', 'api'), async ({ catalogApi }) => {
  83  |       await expect(catalogApi.deleteItem(999_999_999)).rejects.toThrow('DELETE /api/catalog/items/999999999 -> 404');
  84  |     });
  85  | 
  86  |     test('Catalog - POST /items without a name returns the documented 400', claims('CAT-VAL-CREATE-NO-NAME', 'api'), async ({ catalogApi }) => {
  87  |       // Known bug: a missing name fails in the database and returns an undocumented 500.
  88  |       await knownBug('issue-2026-11-25-35712', async () => {
> 89  |         await expect(catalogApi.createItem({ name: undefined } as never, 1)).rejects.toThrow('POST /api/catalog/items -> 400');
      |                                                                                      ^ Error: expect(received).rejects.toThrow(expected)
  90  |       });
  91  |     });
  92  | 
  93  |     test("Catalog - PUT /items (v1) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
  94  |       const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };
  95  | 
  96  |       const result = await catalogApi.updateItemV1Status(item);
  97  | 
  98  |       expect(result.status).toBe(404);
  99  |       await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
  100 |     });
  101 | 
  102 |     test("Catalog - PUT /items/{id} (v2) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
  103 |       const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };
  104 | 
  105 |       const result = await catalogApi.updateItemV2Status(MISSING_ITEM_ID, item);
  106 | 
  107 |       expect(result.status).toBe(404);
  108 |       await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
  109 |     });
  110 | 
  111 |     test('Catalog - PUT /items/{id} with no body returns the documented 400', claims('CAT-VAL-UPDATE-NO-BODY', 'api'), async ({ catalogApi, testData }) => {
  112 |       const created = await testData.catalogItems.create();
  113 | 
  114 |       const result = await catalogApi.updateItemV2Status(created.id);
  115 | 
  116 |       expect(result.status).toBe(400);
  117 |     });
  118 | 
  119 |     test('Catalog - PUT /items/{id} whose body names another id returns the documented 400 and leaves the item unchanged', claims('CAT-VAL-UPDATE-ID-MISMATCH', 'api'), async ({ catalogApi, testData }) => {
  120 |       const created = await testData.catalogItems.create({ price: 14.25 });
  121 |       const body = { ...(await catalogApi.getItem(created.id)), id: MISSING_ITEM_ID, price: 21.75 };
  122 | 
  123 |       // Known bug: a different id in the body fails in the database and returns an undocumented 500.
  124 |       await knownBug('issue-2026-12-15-69009', async () => {
  125 |         const result = await catalogApi.updateItemV2Status(created.id, body);
  126 | 
  127 |         expect(result.status).toBe(400);
  128 |         expect((await catalogApi.getItem(created.id)).price, 'price left as it was').toBe(created.price);
  129 |       });
  130 |     });
  131 | 
  132 |     test('Catalog - PUT /items/{id} without a name returns the documented 400 and the item keeps its name', claims('CAT-VAL-UPDATE-NO-NAME', 'api'), async ({ catalogApi, testData }) => {
  133 |       const created = await testData.catalogItems.create();
  134 |       const { name: _name, ...withoutName } = await catalogApi.getItem(created.id);
  135 | 
  136 |       // Known bug: an update without a name fails in the database and returns an undocumented 500.
  137 |       await knownBug('issue-2026-12-15-39459', async () => {
  138 |         const result = await catalogApi.updateItemV2Status(created.id, withoutName);
  139 | 
  140 |         expect(result.status).toBe(400);
  141 |         expect((await catalogApi.getItem(created.id)).name).toBe(created.name);
  142 |       });
  143 |     });
  144 | 
  145 |     test('Catalog - PUT /items (v1) without an item id returns the documented 400 asking for the id', claims('CAT-VAL-UPDATE-V1-NO-ID', 'api'), async ({ catalogApi, testData }) => {
  146 |       const created = await testData.catalogItems.create();
  147 |       const { id: _id, ...withoutId } = await catalogApi.getItem(created.id);
  148 | 
  149 |       const result = await catalogApi.updateItemV1Status(withoutId);
  150 | 
  151 |       // Known bug: the id defaults to 0, so the update answers 404 'Item with id 0 not found.'.
  152 |       await knownBug('issue-2026-12-15-69106', async () => {
  153 |         expect(result).toEqual({ status: 400, detail: 'Item id must be provided in the request body.' });
  154 |       });
  155 |     });
  156 |   });
  157 | });
  158 | 
  159 | test.describe('Contract validator', { tag: ['@suite', '@api-contract'] }, () => {
  160 |   const validator = new ContractValidator('catalog-v1', catalogV1 as unknown as OpenApiDocument);
  161 |   const getItem = { method: 'get', path: '/api/catalog/items/{id}' } as const;
  162 |   const validItem = {
  163 |     id: 1, name: 'Item', description: null, price: 9.99, pictureFileName: null,
  164 |     catalogTypeId: 1, catalogType: null, catalogBrandId: 1, catalogBrand: null,
  165 |     availableStock: 1, restockThreshold: 0, maxStockThreshold: 10, onReorder: false,
  166 |   };
  167 |   const check = (status: number, body: unknown, contentType = 'application/json; charset=utf-8') =>
  168 |     () => validator.check(getItem, status, contentType, typeof body === 'string' ? body : JSON.stringify(body));
  169 | 
  170 |   test('Contract validator - Accepts a response that matches the contract', () => {
  171 |     expect(check(200, validItem)).not.toThrow();
  172 |   });
  173 | 
  174 |   test('Contract validator - Rejects a missing non-nullable property', () => {
  175 |     const { price: _price, ...withoutPrice } = validItem;
  176 | 
  177 |     expect(check(200, withoutPrice)).toThrow(ContractError);
  178 |     expect(check(200, withoutPrice)).toThrow("must have required property 'price'");
  179 |   });
  180 | 
  181 |   test('Contract validator - Rejects a number sent as a string', () => {
  182 |     expect(check(200, { ...validItem, price: '9.99' })).toThrow('/price must be number');
  183 |   });
  184 | 
  185 |   test('Contract validator - Rejects an int32 value out of range', () => {
  186 |     expect(check(200, { ...validItem, id: 2 ** 31 })).toThrow('/id must match format "int32"');
  187 |   });
  188 | 
  189 |   test("Contract validator - Rejects a status the contract doesn't document", () => {
```