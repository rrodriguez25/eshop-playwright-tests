# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/ordering.ui.spec.ts >> Order status over time >> Ordering - Open orders page shows Cancelled without a reload when stock is short
- Location: tests/ui/ordering.ui.spec.ts:308:3

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('22', { exact: true }) }).locator('.order-status')
Expected: "Cancelled"
Received: "AwaitingValidation"
Timeout:  10000ms

Call log:
  - Expect "toHaveText" getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('22', { exact: true }) }).locator('.order-status') with timeout 10000ms
  - waiting for getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('22', { exact: true }) }).locator('.order-status')
    24 × locator resolved to <div b-wj5xq5xnn5="" class="order-status">…</div>
       - unexpected value "AwaitingValidation"

```

```yaml
- text: AwaitingValidation
```

# Test source

```ts
  222 |       .toEqual(dateNumbers(date.slice(0, 10)));
  223 |   });
  224 | 
  225 |   test("Ordering - Orders page shows an order's status", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
  226 |     const placed = await testData.orders.place();
  227 | 
  228 |     await ordersPage.goto();
  229 | 
  230 |     await ordersPage.verifyPageIsOpen();
  231 |     // Read within eShop's one-minute grace period, before the order moves on by itself.
  232 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  233 |   });
  234 | 
  235 |   test("Ordering - Orders page shows an order's total", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
  236 |     const placed = await testData.orders.place({ lines: [{ price: 12.5, quantity: 1 }, { price: 7.25, quantity: 2 }] });
  237 | 
  238 |     await ordersPage.goto();
  239 | 
  240 |     await ordersPage.verifyPageIsOpen();
  241 |     await expect(ordersPage.orderTotal(placed.orderNumber), '1 × 12.50 + 2 × 7.25').toHaveText('$27.00');
  242 |   });
  243 | 
  244 |   test("Ordering - Order's total is units times unit price over its lines, shown with two decimals", claims('ORD-READ-ORDERS-TOTAL', 'ui'), async ({ ordersPage, testData }) => {
  245 |     // 3 × 4.10 + 2 × 2.50 = 17.30: no line alone makes it, and its second decimal is a zero the
  246 |     // format must keep.
  247 |     const placed = await testData.orders.place({ lines: [{ price: 4.1, quantity: 3 }, { price: 2.5, quantity: 2 }] });
  248 | 
  249 |     await ordersPage.goto();
  250 | 
  251 |     await ordersPage.verifyPageIsOpen();
  252 |     await expect(ordersPage.orderTotal(placed.orderNumber)).toHaveText('$17.30');
  253 |   });
  254 | 
  255 |   test("Ordering - Orders page leaves out another user's orders", claims('ORD-READ-ORDERS-OWN', 'ui'), async ({ ordersPage, testData }) => {
  256 |     const own = await testData.orders.place();
  257 |     const otherBuyer = await testData.users.create();
  258 |     const others = await testData.orders.place({ buyer: otherBuyer });
  259 | 
  260 |     await ordersPage.goto();
  261 | 
  262 |     await ordersPage.verifyPageIsOpen();
  263 |     await expect(ordersPage.order(own.orderNumber)).toBeVisible();
  264 |     await expect(ordersPage.order(others.orderNumber)).toHaveCount(0);
  265 |   });
  266 | 
  267 |   test('Ordering - Order cancelled through the API shows Cancelled', claims('ORD-WRITE-CANCEL-SHOWN', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
  268 |     const placed = await testData.orders.place();
  269 |     // The web app has no cancel button: cancelling is API only.
  270 |     await orderingApi.cancelOrder(placed.orderNumber);
  271 | 
  272 |     await ordersPage.goto();
  273 | 
  274 |     await ordersPage.verifyPageIsOpen();
  275 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled);
  276 |   });
  277 | });
  278 | 
  279 | test.describe('Order status over time', { tag: '@ordering' }, () => {
  280 |   // A user of its own, so the orders seeded are the user's only ones.
  281 |   test.use({ user: 'new' });
  282 |   // eShop moves orders on by itself, on a queue shared with every describe that lets orders run;
  283 |   // the budget and what counts toward it are in `ORDER_PIPELINE_TIMEOUT`.
  284 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  285 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  286 | 
  287 |   test('Ordering - Order for items in stock becomes Paid by itself', claims('ORD-FX-STATUS-TO-PAID', 'ui'), async ({ ordersPage, testData }) => {
  288 |     const placed = await testData.orders.place();
  289 | 
  290 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  291 |     await expect(async () => {
  292 |       await ordersPage.goto();
  293 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
  294 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  295 |   });
  296 | 
  297 |   test("Ordering - Open orders page shows an order's new status without a reload", claims('ORD-FX-ORDERS-PAGE-REFRESH', 'ui'), async ({ ordersPage, testData }) => {
  298 |     const placed = await testData.orders.place();
  299 |     await ordersPage.goto();
  300 |     await ordersPage.verifyPageIsOpen();
  301 |     // Precondition: the page was loaded before the status changed.
  302 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  303 | 
  304 |     // The first status after Submitted: set once the grace period ends, ahead of the slow steps.
  305 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.awaitingValidation, { timeout: STATUS_CHANGE_TIMEOUT });
  306 |   });
  307 | 
  308 |   test('Ordering - Open orders page shows Cancelled without a reload when stock is short', claims('ORD-FX-STOCK-REJECTED-REFRESH', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
  309 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  310 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  311 |     await ordersPage.goto();
  312 |     await ordersPage.verifyPageIsOpen();
  313 |     // Precondition: the page was loaded before the status changed.
  314 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  315 | 
  316 |     // Wait for eShop to cancel the order, read through the API, so the page has only the push left.
  317 |     await expect.poll(async () => (await orderingApi.getOrder(placed.orderNumber)).status, { timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  318 |       .toBe(STATUS.cancelled);
  319 |     // Open orders page doesn't show Cancelled when stock is short
  320 |     await knownBug('issue-2026-12-02-11995', async () => {
  321 |       // The web app pushes a status change to an open page as it happens; 10 s leaves room for it.
> 322 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 10_000 });
      |                                                                ^ Error: expect(locator).toHaveText(expected) failed
  323 |     });
  324 |   });
  325 | });
  326 | 
  327 | test.describe('Order status over time, critical', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  328 |   test.use({ user: 'new' });
  329 |   // Same pipeline and budget as "Order status over time" above.
  330 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  331 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  332 | 
  333 |   test('Ordering - Order for more units than in stock is cancelled', claims('ORD-FX-STOCK-REJECTED', 'ui'), async ({ ordersPage, testData }) => {
  334 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  335 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  336 | 
  337 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  338 |     await expect(async () => {
  339 |       await ordersPage.goto();
  340 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 1_000 });
  341 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  342 |   });
  343 | });
  344 | 
  345 | test.describe('Checkout form, prefilled', { tag: '@ordering' }, () => {
  346 |   // Every test user gets the same default address, so this user gets one of its own: a value the
  347 |   // form could only have taken from this user's profile.
  348 |   const PROFILE: Address = { street: '742 Evergreen Terrace', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' };
  349 | 
  350 |   for (const field of ADDRESS_FIELDS) {
  351 |     const label = CheckoutPage.TEXTS.labels[field];
  352 |     test(`Ordering - Checkout ${label} starts filled from the user's profile`, claims('ORD-UI-CHECKOUT-PREFILLED', 'ui'), async ({ checkoutPage, testData, logInAs }) => {
  353 |       const shopper = await testData.users.create(PROFILE);
  354 |       await logInAs(shopper);
  355 | 
  356 |       await checkoutPage.goto();
  357 | 
  358 |       await checkoutPage.verifyPageIsOpen();
  359 |       await expect(checkoutPage.input(field)).toHaveValue(shopper[PROFILE_FIELD[field]]);
  360 |     });
  361 |   }
  362 | });
  363 | 
  364 | test.describe('Buying, critical', { tag: ['@ordering', '@basket', '@catalog', '@critical'] }, () => {
  365 |   // A user of its own, so the order placed is the user's only one.
  366 |   test.use({ user: 'new' });
  367 |   // Same pipeline and budget as "Order status over time" above; this test's one order takes 2 steps.
  368 |   test.describe.configure({ timeout: ORDER_PIPELINE_TEST_TIMEOUT });
  369 |   const STATUS_CHANGE_TIMEOUT = ORDER_PIPELINE_TIMEOUT;
  370 | 
  371 |   test('Ordering - A customer buys two products: the order is Paid and the stock drops', claims('ORD-FX-BUY-PICKED-PAID', 'ui'), async ({ itemPage, cartPage, checkoutPage, catalogApi, orderingApi, testData }) => {
  372 |     const first = await testData.catalogItems.create({ availableStock: 10 });
  373 |     const second = await testData.catalogItems.create({ availableStock: 10 });
  374 | 
  375 |     await addItemToBag(itemPage, first, 1);
  376 |     await addItemToBag(itemPage, second, 2);
  377 |     await cartPage.goto();
  378 |     await cartPage.verifyPageIsOpen();
  379 |     await cartPage.checkOutLink.click();
  380 |     await checkoutPage.verifyPageIsOpen();
  381 |     const ordersPage = await checkoutPage.placeOrder();
  382 |     const orderNumber = await onlyOrderNumber(orderingApi);
  383 | 
  384 |     const lines = (await orderingApi.getOrder(orderNumber)).orderItems ?? [];
  385 |     expect(lines.map((line) => [line.productName, Number(line.units)]).sort(), 'one order with the two products bought')
  386 |       .toEqual([[first.name, 1], [second.name, 2]].sort());
  387 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  388 |     await expect(async () => {
  389 |       await ordersPage.goto();
  390 |       await expect(ordersPage.orderStatus(orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
  391 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  392 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  393 |     await expect.poll(async () => [(await catalogApi.getItem(first.id)).availableStock, (await catalogApi.getItem(second.id)).availableStock], {
  394 |       message: '10 in stock each, 1 and 2 bought', timeout: 30_000,
  395 |     }).toEqual([9, 8]);
  396 |   });
  397 | });
  398 | 
```