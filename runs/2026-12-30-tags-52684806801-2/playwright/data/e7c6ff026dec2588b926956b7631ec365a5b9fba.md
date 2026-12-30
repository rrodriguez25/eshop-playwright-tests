# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/item.ui.spec.ts >> Item page >> Catalog - Item id -1 shows a not-found message
- Location: tests/ui/item.ui.spec.ts:137:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Not found' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Not found' }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Not found' })

```

```yaml
- heading "An unhandled exception occurred while processing the request." [level=1]
- text: "HttpRequestException: Response status code does not indicate success: 400 (Bad Request)."
- paragraph: System.Net.Http.HttpResponseMessage.EnsureSuccessStatusCode()
- list:
  - listitem: Stack
  - listitem: Query
  - listitem: Cookies
  - listitem: Headers
  - listitem: Routing
- list:
  - listitem:
    - 'heading "HttpRequestException: Response status code does not indicate success: 400 (Bad Request)." [level=2]'
    - list:
      - listitem:
        - heading "System.Net.Http.HttpResponseMessage.EnsureSuccessStatusCode()" [level=3]
      - listitem:
        - heading "System.Net.Http.Json.HttpClientJsonExtensions.<FromJsonAsyncCore>g__Core|12_0<TValue, TJsonOptions>(HttpClient client, Task<HttpResponseMessage> responseTask, bool usingResponseHeadersRead, CancellationTokenSource linkedCTS, Func<Stream, TJsonOptions, CancellationToken, ValueTask<TValue>> deserializeMethod, TJsonOptions jsonOptions, CancellationToken cancellationToken)" [level=3]
      - listitem:
        - heading "eShop.WebApp.Components.Pages.Item.ItemPage.OnInitializedAsync() in ItemPage.razor" [level=3]:
          - text: eShop.WebApp.Components.Pages.Item.ItemPage.OnInitializedAsync() in
          - code: ItemPage.razor
        - button "+"
        - list:
          - listitem: item = await CatalogService.GetCatalogItem(ItemId);
      - listitem:
        - heading "Microsoft.AspNetCore.Components.ComponentBase.RunInitAndSetParametersAsync()" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.RenderTree.Renderer.GetErrorHandledTask(Task taskToHandle, ComponentState owningComponentState)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.RenderTree.Renderer.GetErrorHandledTask(Task taskToHandle, ComponentState owningComponentState)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Endpoints.EndpointHtmlRenderer.<WaitForNonStreamingPendingTasks>g__Execute|58_0()" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Endpoints.EndpointHtmlRenderer.WaitForResultReady(bool waitForQuiescence, PrerenderedComponentHtmlContent result)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Endpoints.EndpointHtmlRenderer.RenderEndpointComponent(HttpContext httpContext, Type rootComponentType, ParameterView parameters, bool waitForQuiescence)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Endpoints.RazorComponentEndpointInvoker.RenderComponentCore(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Endpoints.RazorComponentEndpointInvoker.RenderComponentCore(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Components.Rendering.RendererSynchronizationContext+<>c+<<InvokeAsync>b__10_0>d.MoveNext()" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Builder.ServerRazorComponentsEndpointConventionBuilderExtensions+<>c__DisplayClass1_1.<AddInteractiveServerRenderMode>b__1(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Authorization.AuthorizationMiddleware.Invoke(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Authentication.AuthenticationMiddleware.Invoke(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Antiforgery.CsrfProtectionMiddleware.InvokeCoreAsync(HttpContext context)" [level=3]
      - listitem:
        - heading "Microsoft.AspNetCore.Diagnostics.DeveloperExceptionPageMiddlewareImpl.Invoke(HttpContext context)" [level=3]
  - listitem:
    - button "Show raw exception details"
```

# Test source

```ts
  44  | 
  45  |     await expect(itemPage.price).toHaveText('$37.45');
  46  |   });
  47  | 
  48  |   test('Catalog - Item page shows a price of 1,000 or more with thousands separators', claims('CAT-UI-ITEM-PRICE-FORMAT', 'ui'), async ({ itemPage, testData }) => {
  49  |     const item = await testData.catalogItems.create({ price: 1234.5 });
  50  | 
  51  |     await itemPage.goto({ itemId: item.id });
  52  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  53  | 
  54  |     await expect(itemPage.price).toHaveText('$1,234.50');
  55  |   });
  56  | 
  57  |   test('Catalog - Item page shows the new price after the price changes', claims('CAT-UI-ITEM-PRICE-CHANGED', 'ui'), async ({ itemPage, testData, catalogApi }) => {
  58  |     const item = await testData.catalogItems.create({ price: 20 });
  59  |     await itemPage.goto({ itemId: item.id });
  60  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  61  |     // Precondition: the page showed the old price before the change.
  62  |     await expect(itemPage.price).toHaveText('$20.00');
  63  | 
  64  |     await catalogApi.updateItem(item.id, { price: 25.5 });
  65  |     await itemPage.goto({ itemId: item.id });
  66  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  67  | 
  68  |     await expect(itemPage.price).toHaveText('$25.50');
  69  |   });
  70  | 
  71  |   test('Catalog - Choosing the item picture opens an enlarged view of it', claims('CAT-UI-ITEM-ZOOM', 'ui'), async ({ itemPage, testData }) => {
  72  |     const item = await testData.catalogItems.create();
  73  |     await itemPage.goto({ itemId: item.id });
  74  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  75  | 
  76  |     await itemPage.zoomImageButton.click();
  77  | 
  78  |     await expect(itemPage.imageDialog).toBeVisible();
  79  |     await expect(itemPage.enlargedImage).toBeVisible();
  80  |     await expect(itemPage.enlargedImage).toHaveAccessibleName(item.name);
  81  |   });
  82  | 
  83  |   test('Catalog - Close image closes the enlarged item picture', claims('CAT-UI-ITEM-ZOOM', 'ui'), async ({ itemPage, testData }) => {
  84  |     const item = await testData.catalogItems.create();
  85  |     await itemPage.goto({ itemId: item.id });
  86  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  87  |     await itemPage.zoomImageButton.click();
  88  | 
  89  |     await itemPage.closeImageButton.click();
  90  | 
  91  |     await expect(itemPage.imageDialog).toBeHidden();
  92  |   });
  93  | 
  94  |   test('Catalog - Missing item shows a not-found message', claims('CAT-UI-ITEM-NOT-FOUND', 'ui'), async ({ itemPage }) => {
  95  |     // Known bug: eShop answers 404 with an empty body, so the not-found message never renders.
  96  |     // The navigation is inside the wrapper because the bug shows there too: a headed Chromium
  97  |     // (VS Code with "Show browser", --headed) rejects the empty 404 and goto throws, while a
  98  |     // headless one loads a blank page and the heading never appears.
  99  |     await knownBug('issue-2026-11-25-49350', async () => {
  100 |       await itemPage.goto({ itemId: MISSING_ITEM_ID });
  101 |       await expect(itemPage.notFoundHeading).toBeVisible();
  102 |       await expect(itemPage.notFoundMessage).toBeVisible();
  103 |     });
  104 |   });
  105 | 
  106 |   test('Catalog - Back to catalog returns to the filtered catalog page the item was opened from', claims('CAT-ROUTE-ITEM-BACK-FILTERED', 'ui'), async ({ page, homePage, catalogApi }) => {
  107 |     // A brand only seeded items have, so its second page stays put while other tests create items.
  108 |     const { brands: [brand] } = await seededTypesAndBrands(catalogApi);
  109 |     const { data: [product] } = await catalogApi.getItems({ brand: [brand.id], pageIndex: 1, pageSize: HomePage.PAGE_SIZE });
  110 |     if (!product) throw new Error(`Brand ${brand.name} has no second catalog page`);
  111 |     await homePage.gotoWithQuery({ brand: brand.id, page: 2 });
  112 |     await homePage.verifyPageIsOpen();
  113 |     const itemPage = await homePage.openProduct(product.name, brand.name);
  114 | 
  115 |     await itemPage.backToCatalogLink.click();
  116 | 
  117 |     await homePage.verifyPageIsOpen();
  118 |     await expect(page, 'the address names the brand and page 2').toHaveURL(url =>
  119 |       url.searchParams.getAll('brand').join() === String(brand.id) && url.searchParams.get('page') === '2');
  120 |     await homePage.verifySelectedFilters({ brands: [brand.name], types: [] });
  121 |     await expect(homePage.currentPage).toHaveText('2');
  122 |   });
  123 | 
  124 |   test('Catalog - Back to catalog on an item page opened directly goes to the unfiltered catalog', claims('CAT-ROUTE-ITEM-BACK-DIRECT', 'ui'), async ({ page, homePage, itemPage, catalogApi }) => {
  125 |     const item = await findSeededCatalogItem(catalogApi);
  126 |     await itemPage.goto({ itemId: item.id });
  127 |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  128 | 
  129 |     await itemPage.backToCatalogLink.click();
  130 | 
  131 |     await homePage.verifyPageIsOpen();
  132 |     await expect(page, 'the catalog address carries no filter').toHaveURL(url => url.search === '');
  133 |     await homePage.verifySelectedFilters({ brands: [], types: [] });
  134 |   });
  135 | 
  136 |   for (const itemId of [0, -1]) {
  137 |     test(`Catalog - Item id ${itemId} shows a not-found message`, claims('CAT-UI-ITEM-ID-INVALID', 'ui'), async ({ itemPage }) => {
  138 |       // Known bug: an id of 0 or less answers 500, as the page catches only the Catalog API's 404.
  139 |       // The navigation is inside the wrapper: once the 400 is handled, the page may answer an
  140 |       // empty 404 like a missing item (issue-2026-11-25-49350), which makes goto throw when headed.
  141 |       // So a fix of this bug alone still fails here: it shows as fixed only once 49350 is fixed too.
  142 |       await knownBug('issue-2026-12-15-63894', async () => {
  143 |         await itemPage.goto({ itemId });
> 144 |         await expect(itemPage.notFoundHeading).toBeVisible();
      |                                                ^ Error: expect(locator).toBeVisible() failed
  145 |         await expect(itemPage.notFoundMessage).toBeVisible();
  146 |       });
  147 |     });
  148 |   }
  149 | });
  150 | 
```