# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/ordering.ui.spec.ts >> Order status over time >> Ordering - Open orders page shows Cancelled without a reload when stock is short
- Location: tests/ui/ordering.ui.spec.ts:325:3

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('26', { exact: true }) }).locator('.order-status')
Expected: "Cancelled"
Received: "AwaitingValidation"
Timeout:  10000ms

Call log:
  - Expect "toHaveText" getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('26', { exact: true }) }).locator('.order-status') with timeout 10000ms
  - waiting for getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('26', { exact: true }) }).locator('.order-status')
    24 × locator resolved to <div b-wj5xq5xnn5="" class="order-status">…</div>
       - unexpected value "AwaitingValidation"

```

```yaml
- text: AwaitingValidation
```

# Test source

```ts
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
  282 |   // eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  283 |   // then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event
  284 |   // queue (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by
  285 |   // every order in the pipeline. Two describes let orders run: this one (6 steps) and "orders eShop
  286 |   // moves on" in `tests/api/ordering.api.spec.ts` (9 steps), which `pnpm test` runs at the same
  287 |   // time. Both run three times at once (`--repeat-each=3`): 45 steps, so the last can wait
  288 |   // 90 s + 45 × 10 s = 540 s. Other tests' orders stay out of the queue: they are cancelled while
  289 |   // still submitted, when their user is cleaned up.
  290 |   test.describe.configure({ timeout: 660_000 });
  291 |   const STATUS_CHANGE_TIMEOUT = 570_000;
  292 | 
  293 |   test('Ordering - Order for items in stock becomes Paid by itself', claims('ORD-FX-STATUS-TO-PAID', 'ui'), async ({ ordersPage, testData }) => {
  294 |     const placed = await testData.orders.place();
  295 | 
  296 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  297 |     await expect(async () => {
  298 |       await ordersPage.goto();
  299 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
  300 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  301 |   });
  302 | 
  303 |   test("Ordering - Open orders page shows an order's new status without a reload", claims('ORD-FX-ORDERS-PAGE-REFRESH', 'ui'), async ({ ordersPage, testData }) => {
  304 |     const placed = await testData.orders.place();
  305 |     await ordersPage.goto();
  306 |     await ordersPage.verifyPageIsOpen();
  307 |     // Precondition: the page was loaded before the status changed.
  308 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  309 | 
  310 |     // The first status after Submitted: set once the grace period ends, ahead of the slow steps.
  311 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.awaitingValidation, { timeout: STATUS_CHANGE_TIMEOUT });
  312 |   });
  313 | 
  314 |   test('Ordering - Order for more units than in stock is cancelled', claims('ORD-FX-STOCK-REJECTED', 'ui'), async ({ ordersPage, testData }) => {
  315 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  316 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  317 | 
  318 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  319 |     await expect(async () => {
  320 |       await ordersPage.goto();
  321 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 1_000 });
  322 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  323 |   });
  324 | 
  325 |   test('Ordering - Open orders page shows Cancelled without a reload when stock is short', claims('ORD-FX-STOCK-REJECTED-REFRESH', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
  326 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  327 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  328 |     await ordersPage.goto();
  329 |     await ordersPage.verifyPageIsOpen();
  330 |     // Precondition: the page was loaded before the status changed.
  331 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  332 | 
  333 |     // Wait for eShop to cancel the order, read through the API, so the page has only the push left.
  334 |     await expect.poll(async () => (await orderingApi.getOrder(placed.orderNumber)).status, { timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  335 |       .toBe(STATUS.cancelled);
  336 |     // Open orders page doesn't show Cancelled when stock is short
  337 |     await knownBug('issue-2026-12-02-11995', async () => {
  338 |       // The web app pushes a status change to an open page as it happens; 10 s leaves room for it.
> 339 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 10_000 });
      |                                                                ^ Error: expect(locator).toHaveText(expected) failed
  340 |     });
  341 |   });
  342 | });
  343 | 
  344 | test.describe('Checkout form, prefilled', { tag: '@ordering' }, () => {
  345 |   // Every test user gets the same default address, so this user gets one of its own: a value the
  346 |   // form could only have taken from this user's profile.
  347 |   const PROFILE: Address = { street: '742 Evergreen Terrace', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' };
  348 | 
  349 |   for (const field of ADDRESS_FIELDS) {
  350 |     const label = CheckoutPage.TEXTS.labels[field];
  351 |     test(`Ordering - Checkout ${label} starts filled from the user's profile`, claims('ORD-UI-CHECKOUT-PREFILLED', 'ui'), async ({ checkoutPage, testData, logInAs }) => {
  352 |       const shopper = await testData.users.create(PROFILE);
  353 |       await logInAs(shopper);
  354 | 
  355 |       await checkoutPage.goto();
  356 | 
  357 |       await checkoutPage.verifyPageIsOpen();
  358 |       await expect(checkoutPage.input(field)).toHaveValue(shopper[PROFILE_FIELD[field]]);
  359 |     });
  360 |   }
  361 | });
  362 | 
```