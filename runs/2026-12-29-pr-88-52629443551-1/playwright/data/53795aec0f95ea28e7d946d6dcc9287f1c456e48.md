# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/catalog-contract.api.spec.ts >> Catalog API contract >> error responses >> Catalog - PUT /items (v1) without an item id returns the documented 400 asking for the id
- Location: tests/api/catalog-contract.api.spec.ts:148:5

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
  56  | 
  57  |           expect(status).toBe(400);
  58  |         });
  59  |       });
  60  |     }
  61  | 
  62  |     test('Catalog - GET /items/withsemanticrelevance (v2) with no search text returns the documented 400', claims('CAT-VAL-SEMANTIC-NO-TEXT', 'api'), async ({ catalogApi }) => {
  63  |       const status = await catalogApi.searchItemsStatus();
  64  | 
  65  |       expect(status).toBe(400);
  66  |     });
  67  | 
  68  |     test('Catalog - GET /items/withsemanticrelevance (v2) with empty search text returns the documented 400', claims('CAT-VAL-SEMANTIC-EMPTY-TEXT', 'api'), async ({ catalogApi }) => {
  69  |       const status = await catalogApi.searchItemsStatus('');
  70  | 
  71  |       // Known bug: empty search text answers 200 with the whole catalog.
  72  |       await knownBug('issue-2026-12-15-36587', async () => {
  73  |         expect(status).toBe(400);
  74  |       });
  75  |     });
  76  | 
  77  |     test('Catalog - GET /items/{id} with an invalid id returns the documented 400', claims('CAT-VAL-ITEM-ID-INVALID', 'api'), async ({ catalogApi }) => {
  78  |       await expect(catalogApi.getItem(0)).rejects.toThrow('GET /api/catalog/items/0 -> 400');
  79  |     });
  80  | 
  81  |     test('Catalog - GET /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-ITEM-MISSING', 'api'), async ({ catalogApi }) => {
  82  |       await expect(catalogApi.getItem(999_999_999)).rejects.toThrow('GET /api/catalog/items/999999999 -> 404');
  83  |     });
  84  | 
  85  |     test('Catalog - DELETE /items/{id} for a missing item returns the documented 404', claims('CAT-VAL-DELETE-MISSING', 'api'), async ({ catalogApi }) => {
  86  |       await expect(catalogApi.deleteItem(999_999_999)).rejects.toThrow('DELETE /api/catalog/items/999999999 -> 404');
  87  |     });
  88  | 
  89  |     test('Catalog - POST /items without a name returns the documented 400', claims('CAT-VAL-CREATE-NO-NAME', 'api'), async ({ catalogApi }) => {
  90  |       // Known bug: a missing name fails in the database and returns an undocumented 500.
  91  |       await knownBug('issue-2026-11-25-35712', async () => {
  92  |         await expect(catalogApi.createItem({ name: undefined } as never, 1)).rejects.toThrow('POST /api/catalog/items -> 400');
  93  |       });
  94  |     });
  95  | 
  96  |     test("Catalog - PUT /items (v1) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
  97  |       const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };
  98  | 
  99  |       const result = await catalogApi.updateItemV1Status(item);
  100 | 
  101 |       expect(result.status).toBe(404);
  102 |       await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
  103 |     });
  104 | 
  105 |     test("Catalog - PUT /items/{id} (v2) for an item that doesn't exist returns the documented 404 and creates nothing", claims('CAT-VAL-UPDATE-MISSING', 'api'), async ({ catalogApi }) => {
  106 |       const item = { ...(await buildCatalogItem(catalogApi)), id: MISSING_ITEM_ID };
  107 | 
  108 |       const result = await catalogApi.updateItemV2Status(MISSING_ITEM_ID, item);
  109 | 
  110 |       expect(result.status).toBe(404);
  111 |       await expect(catalogApi.getItem(MISSING_ITEM_ID)).rejects.toThrow(`GET /api/catalog/items/${MISSING_ITEM_ID} -> 404`);
  112 |     });
  113 | 
  114 |     test('Catalog - PUT /items/{id} with no body returns the documented 400', claims('CAT-VAL-UPDATE-NO-BODY', 'api'), async ({ catalogApi, testData }) => {
  115 |       const created = await testData.catalogItems.create();
  116 | 
  117 |       const result = await catalogApi.updateItemV2Status(created.id);
  118 | 
  119 |       expect(result.status).toBe(400);
  120 |     });
  121 | 
  122 |     test('Catalog - PUT /items/{id} whose body names another id returns the documented 400 and leaves the item unchanged', claims('CAT-VAL-UPDATE-ID-MISMATCH', 'api'), async ({ catalogApi, testData }) => {
  123 |       const created = await testData.catalogItems.create({ price: 14.25 });
  124 |       const body = { ...(await catalogApi.getItem(created.id)), id: MISSING_ITEM_ID, price: 21.75 };
  125 | 
  126 |       // Known bug: a different id in the body fails in the database and returns an undocumented 500.
  127 |       await knownBug('issue-2026-12-15-69009', async () => {
  128 |         const result = await catalogApi.updateItemV2Status(created.id, body);
  129 | 
  130 |         expect(result.status).toBe(400);
  131 |         expect((await catalogApi.getItem(created.id)).price, 'price left as it was').toBe(created.price);
  132 |       });
  133 |     });
  134 | 
  135 |     test('Catalog - PUT /items/{id} without a name returns the documented 400 and the item keeps its name', claims('CAT-VAL-UPDATE-NO-NAME', 'api'), async ({ catalogApi, testData }) => {
  136 |       const created = await testData.catalogItems.create();
  137 |       const { name: _name, ...withoutName } = await catalogApi.getItem(created.id);
  138 | 
  139 |       // Known bug: an update without a name fails in the database and returns an undocumented 500.
  140 |       await knownBug('issue-2026-12-15-39459', async () => {
  141 |         const result = await catalogApi.updateItemV2Status(created.id, withoutName);
  142 | 
  143 |         expect(result.status).toBe(400);
  144 |         expect((await catalogApi.getItem(created.id)).name).toBe(created.name);
  145 |       });
  146 |     });
  147 | 
  148 |     test('Catalog - PUT /items (v1) without an item id returns the documented 400 asking for the id', claims('CAT-VAL-UPDATE-V1-NO-ID', 'api'), async ({ catalogApi, testData }) => {
  149 |       const created = await testData.catalogItems.create();
  150 |       const { id: _id, ...withoutId } = await catalogApi.getItem(created.id);
  151 | 
  152 |       const result = await catalogApi.updateItemV1Status(withoutId);
  153 | 
  154 |       // Known bug: the id defaults to 0, so the update answers 404 'Item with id 0 not found.'.
  155 |       await knownBug('issue-2026-12-15-69106', async () => {
> 156 |         expect(result).toEqual({ status: 400, detail: 'Item id must be provided in the request body.' });
      |                        ^ Error: expect(received).toEqual(expected) // deep equality
  157 |       });
  158 |     });
  159 |   });
  160 | });
  161 | 
  162 | test.describe('Contract validator', { tag: ['@suite', '@api-contract'] }, () => {
  163 |   const validator = new ContractValidator('catalog-v1', catalogV1 as unknown as OpenApiDocument);
  164 |   const getItem = { method: 'get', path: '/api/catalog/items/{id}' } as const;
  165 |   const validItem = {
  166 |     id: 1, name: 'Item', description: null, price: 9.99, pictureFileName: null,
  167 |     catalogTypeId: 1, catalogType: null, catalogBrandId: 1, catalogBrand: null,
  168 |     availableStock: 1, restockThreshold: 0, maxStockThreshold: 10, onReorder: false,
  169 |   };
  170 |   const check = (status: number, body: unknown, contentType = 'application/json; charset=utf-8') =>
  171 |     () => validator.check(getItem, status, contentType, typeof body === 'string' ? body : JSON.stringify(body));
  172 | 
  173 |   test('Contract validator - Accepts a response that matches the contract', () => {
  174 |     expect(check(200, validItem)).not.toThrow();
  175 |   });
  176 | 
  177 |   test('Contract validator - Rejects a missing non-nullable property', () => {
  178 |     const { price: _price, ...withoutPrice } = validItem;
  179 | 
  180 |     expect(check(200, withoutPrice)).toThrow(ContractError);
  181 |     expect(check(200, withoutPrice)).toThrow("must have required property 'price'");
  182 |   });
  183 | 
  184 |   test('Contract validator - Rejects a number sent as a string', () => {
  185 |     expect(check(200, { ...validItem, price: '9.99' })).toThrow('/price must be number');
  186 |   });
  187 | 
  188 |   test('Contract validator - Rejects an int32 value out of range', () => {
  189 |     expect(check(200, { ...validItem, id: 2 ** 31 })).toThrow('/id must match format "int32"');
  190 |   });
  191 | 
  192 |   test("Contract validator - Rejects a status the contract doesn't document", () => {
  193 |     expect(check(500, {})).toThrow('status is not in the contract');
  194 |   });
  195 | 
  196 |   test('Contract validator - Accepts a problem details body on an error documented without one', () => {
  197 |     const problem = { type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5', title: 'Not Found', status: 404, traceId: '00-1' };
  198 | 
  199 |     expect(check(404, problem, 'application/problem+json')).not.toThrow();
  200 |   });
  201 | 
  202 |   test('Contract validator - Rejects a malformed problem details body', () => {
  203 |     expect(check(404, { title: 'Not Found', status: 500 }, 'application/problem+json')).toThrow('reports status 500');
  204 |     expect(check(404, { title: 42 }, 'application/problem+json')).toThrow('/title must be string');
  205 |   });
  206 | 
  207 |   test('Contract validator - Rejects any other body where the contract documents none', () => {
  208 |     expect(check(404, { error: 'missing' })).toThrow('the contract documents none');
  209 |   });
  210 | 
  211 |   test('Contract validator - Rejects an undocumented content type', () => {
  212 |     expect(check(200, validItem, 'text/html')).toThrow('content type "text/html" is not in the contract');
  213 |   });
  214 | 
  215 |   test('Contract validator - Accepts a binary body under a documented image content type', () => {
  216 |     const getPicture = { method: 'get', path: '/api/catalog/items/{id}/pic' } as const;
  217 | 
  218 |     expect(() => validator.check(getPicture, 200, 'image/webp', 'RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')).not.toThrow();
  219 |   });
  220 | });
  221 | 
```