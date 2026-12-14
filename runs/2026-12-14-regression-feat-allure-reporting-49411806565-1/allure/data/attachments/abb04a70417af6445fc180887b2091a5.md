# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/catalog-contract.api.spec.ts >> Catalog API contract >> error responses >> Catalog - POST /items without a name returns the documented 400
- Location: tests/api/catalog-contract.api.spec.ts:60:5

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
      at CatalogApiService.createItem (api/catalog-api-service.ts:107:7)
      at tests/api/catalog-contract.api.spec.ts:63:9
      at test-tooling/bugs/known-bug.ts:32:9
      at TestStepInfoImpl._runStepBody (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/worker/workerProcessEntry.js:1315:14)
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2495:20
      at raceAgainstDeadline (node_modules/.pnpm/playwright-core@1.65.1/node_modules/playwright-core/lib/coreBundle.js:4979:10)
      at node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2493:19
      at _TestTypeImpl._step (node_modules/.pnpm/playwright@1.65.1/node_modules/playwright/lib/common/index.js:2490:12)
      at test-tooling/bugs/known-bug.ts:28:5
      at tests/api/catalog-contract.api.spec.ts:62:7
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
  4   | import { createCatalogItem } from '../../helpers/api/catalog';
  5   | 
  6   | // CatalogApiService validates every response against eShop's OpenAPI document, so each call below
  7   | // fails with a ContractError if the response breaks the contract.
  8   | 
  9   | test.describe('Catalog API contract', { tag: ['@catalog', '@api-contract'] }, () => {
  10  |   test.describe('success responses', () => {
  11  |     test('Catalog - GET /items (v2) response matches the contract', async ({ catalogApi }) => {
  12  |       const page = await catalogApi.getItems({ pageSize: 5 });
  13  | 
  14  |       expect(page.data.length).toBeGreaterThan(0);
  15  |     });
  16  | 
  17  |     test('Catalog - GET /items/{id} response matches the contract', claims('CAT-READ-ITEM-BY-ID', 'api'), async ({ catalogApi }) => {
  18  |       const item = await catalogApi.getItem(1);
  19  | 
  20  |       expect(item.id).toBe(1);
  21  |     });
  22  | 
  23  |     test('Catalog - GET /items/by response matches the contract', async ({ catalogApi }) => {
  24  |       const items = await catalogApi.getItemsByIds([1, 2]);
  25  | 
  26  |       expect(items).toHaveLength(2);
  27  |     });
  28  | 
  29  |     test('Catalog - GET /catalogtypes response matches the contract', claims('CAT-READ-TYPES', 'api'), async ({ catalogApi }) => {
  30  |       expect((await catalogApi.getTypes()).length).toBeGreaterThan(0);
  31  |     });
  32  | 
  33  |     test('Catalog - GET /catalogbrands response matches the contract', claims('CAT-READ-BRANDS', 'api'), async ({ catalogApi }) => {
  34  |       expect((await catalogApi.getBrands()).length).toBeGreaterThan(0);
  35  |     });
  36  | 
  37  |     test('Catalog - POST, PUT and DELETE /items responses match the contract', claims('CAT-WRITE-DELETE', 'api'), async ({ catalogApi }) => {
  38  |       const { id } = await createCatalogItem(catalogApi);
  39  | 
  40  |       await catalogApi.updateItem(id, { price: 12.5 });
  41  |       await catalogApi.deleteItem(id);
  42  | 
  43  |       await expect(catalogApi.getItem(id)).rejects.toThrow(/-> 404/);
  44  |     });
  45  |   });
  46  | 
  47  |   test.describe('error responses', () => {
  48  |     test('Catalog - GET /items/{id} with an invalid id returns the documented 400', claims('CAT-VAL-ITEM-ID-INVALID', 'api'), async ({ catalogApi }) => {
  49  |       await expect(catalogApi.getItem(0)).rejects.toThrow('GET /api/catalog/items/0 -> 400');
  50  |     });
  51  | 
  52  |     test('Catalog - GET /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-ITEM-MISSING', 'api'), async ({ catalogApi }) => {
  53  |       await expect(catalogApi.getItem(999_999_999)).rejects.toThrow('GET /api/catalog/items/999999999 -> 404');
  54  |     });
  55  | 
  56  |     test('Catalog - DELETE /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-DELETE-MISSING', 'api'), async ({ catalogApi }) => {
  57  |       await expect(catalogApi.deleteItem(999_999_999)).rejects.toThrow('DELETE /api/catalog/items/999999999 -> 404');
  58  |     });
  59  | 
  60  |     test('Catalog - POST /items without a name returns the documented 400', claims('CAT-VAL-CREATE-NO-NAME', 'api'), async ({ catalogApi }) => {
  61  |       // Known bug: a missing name fails in the database and returns an undocumented 500.
  62  |       await knownBug('issue-2026-11-25-35712', async () => {
> 63  |         await expect(catalogApi.createItem({ name: undefined } as never, 1)).rejects.toThrow('POST /api/catalog/items -> 400');
      |                                                                                      ^ Error: expect(received).rejects.toThrow(expected)
  64  |       });
  65  |     });
  66  |   });
  67  | });
  68  | 
  69  | test.describe('Contract validator', { tag: ['@suite', '@api-contract'] }, () => {
  70  |   const validator = new ContractValidator('catalog-v1', catalogV1 as unknown as OpenApiDocument);
  71  |   const getItem = { method: 'get', path: '/api/catalog/items/{id}' } as const;
  72  |   const validItem = {
  73  |     id: 1, name: 'Item', description: null, price: 9.99, pictureFileName: null,
  74  |     catalogTypeId: 1, catalogType: null, catalogBrandId: 1, catalogBrand: null,
  75  |     availableStock: 1, restockThreshold: 0, maxStockThreshold: 10, onReorder: false,
  76  |   };
  77  |   const check = (status: number, body: unknown, contentType = 'application/json; charset=utf-8') =>
  78  |     () => validator.check(getItem, status, contentType, typeof body === 'string' ? body : JSON.stringify(body));
  79  | 
  80  |   test('Contract validator - Accepts a response that matches the contract', () => {
  81  |     expect(check(200, validItem)).not.toThrow();
  82  |   });
  83  | 
  84  |   test('Contract validator - Rejects a missing non-nullable property', () => {
  85  |     const { price: _price, ...withoutPrice } = validItem;
  86  | 
  87  |     expect(check(200, withoutPrice)).toThrow(ContractError);
  88  |     expect(check(200, withoutPrice)).toThrow("must have required property 'price'");
  89  |   });
  90  | 
  91  |   test('Contract validator - Rejects a number sent as a string', () => {
  92  |     expect(check(200, { ...validItem, price: '9.99' })).toThrow('/price must be number');
  93  |   });
  94  | 
  95  |   test('Contract validator - Rejects an int32 value out of range', () => {
  96  |     expect(check(200, { ...validItem, id: 2 ** 31 })).toThrow('/id must match format "int32"');
  97  |   });
  98  | 
  99  |   test("Contract validator - Rejects a status the contract doesn't document", () => {
  100 |     expect(check(500, {})).toThrow('status is not in the contract');
  101 |   });
  102 | 
  103 |   test('Contract validator - Accepts a problem details body on an error documented without one', () => {
  104 |     const problem = { type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5', title: 'Not Found', status: 404, traceId: '00-1' };
  105 | 
  106 |     expect(check(404, problem, 'application/problem+json')).not.toThrow();
  107 |   });
  108 | 
  109 |   test('Contract validator - Rejects a malformed problem details body', () => {
  110 |     expect(check(404, { title: 'Not Found', status: 500 }, 'application/problem+json')).toThrow('reports status 500');
  111 |     expect(check(404, { title: 42 }, 'application/problem+json')).toThrow('/title must be string');
  112 |   });
  113 | 
  114 |   test('Contract validator - Rejects any other body where the contract documents none', () => {
  115 |     expect(check(404, { error: 'missing' })).toThrow('the contract documents none');
  116 |   });
  117 | 
  118 |   test('Contract validator - Rejects an undocumented content type', () => {
  119 |     expect(check(200, validItem, 'text/html')).toThrow('content type "text/html" is not in the contract');
  120 |   });
  121 | });
  122 | 
```