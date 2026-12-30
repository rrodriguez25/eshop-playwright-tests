# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/catalog-contract.api.spec.ts >> Catalog API contract >> error responses >> Catalog - PUT /items (v1) without an item id returns the documented 400 asking for the id
- Location: tests/api/catalog-contract.api.spec.ts:145:5

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
-   "detail": "Item id must be provided in the request body.",
-   "status": 400,
+   "detail": "Item with id 0 not found.",
+   "status": 404,
  }
```

# Test source

```ts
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
  89  |         await expect(catalogApi.createItem({ name: undefined } as never, 1)).rejects.toThrow('POST /api/catalog/items -> 400');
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
> 153 |         expect(result).toEqual({ status: 400, detail: 'Item id must be provided in the request body.' });
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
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
  190 |     expect(check(500, {})).toThrow('status is not in the contract');
  191 |   });
  192 | 
  193 |   test('Contract validator - Accepts a problem details body on an error documented without one', () => {
  194 |     const problem = { type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5', title: 'Not Found', status: 404, traceId: '00-1' };
  195 | 
  196 |     expect(check(404, problem, 'application/problem+json')).not.toThrow();
  197 |   });
  198 | 
  199 |   test('Contract validator - Rejects a malformed problem details body', () => {
  200 |     expect(check(404, { title: 'Not Found', status: 500 }, 'application/problem+json')).toThrow('reports status 500');
  201 |     expect(check(404, { title: 42 }, 'application/problem+json')).toThrow('/title must be string');
  202 |   });
  203 | 
  204 |   test('Contract validator - Rejects any other body where the contract documents none', () => {
  205 |     expect(check(404, { error: 'missing' })).toThrow('the contract documents none');
  206 |   });
  207 | 
  208 |   test('Contract validator - Rejects an undocumented content type', () => {
  209 |     expect(check(200, validItem, 'text/html')).toThrow('content type "text/html" is not in the contract');
  210 |   });
  211 | 
  212 |   test('Contract validator - Accepts a binary body under a documented image content type', () => {
  213 |     const getPicture = { method: 'get', path: '/api/catalog/items/{id}/pic' } as const;
  214 | 
  215 |     expect(() => validator.check(getPicture, 200, 'image/webp', 'RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')).not.toThrow();
  216 |   });
  217 | });
  218 | 
```