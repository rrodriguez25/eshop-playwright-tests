# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/ordering.ui.spec.ts >> Order status over time >> Ordering - Order for items in stock becomes Paid by itself
- Location: tests/ui/ordering.ui.spec.ts:294:3

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('17', { exact: true }) }).locator('.order-status')
Expected: "Paid"
Received: "Submitted"
Timeout:  1000ms

Call log:
  - Expect "toHaveText" getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('17', { exact: true }) }).locator('.order-status') with timeout 1000ms
  - waiting for getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('17', { exact: true }) }).locator('.order-status')
    11 × locator resolved to <div b-wj5xq5xnn5="" class="order-status">…</div>
       - unexpected value "Submitted"


Call Log:
- Timeout 330000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [active] [ref=f54e1]:
  - banner [ref=f54e2]:
    - generic [ref=f54e3]:
      - link "AdventureWorks home" [ref=f54e4] [cursor=pointer]:
        - /url: ""
        - img "AdventureWorks" [ref=f54e5]
      - navigation "Primary" [ref=f54e6]:
        - link "Shop all" [ref=f54e7] [cursor=pointer]:
          - /url: ""
      - generic [ref=f54e8]:
        - button "Account" [ref=f54e10] [cursor=pointer]
        - link "Shopping bag" [ref=f54e11] [cursor=pointer]:
          - /url: cart
  - heading "Orders" [level=1] [ref=f54e16]
  - main [ref=f54e17]:
    - list [ref=f54e19]:
      - listitem [ref=f54e20]:
        - generic [ref=f54e21]: Number
        - generic [ref=f54e22]: Date
        - generic [ref=f54e23]: Total
        - generic [ref=f54e24]: Status
      - listitem [ref=f54e25]:
        - generic [ref=f54e26]: "17"
        - generic [ref=f54e27]: 12/21/2026 21:41:27
        - generic [ref=f54e28]: $27.00
        - generic [ref=f54e29]: Cancelled
  - contentinfo [ref=f54e31]:
    - generic [ref=f54e32]:
      - generic [ref=f54e33]:
        - generic [ref=f54e34]:
          - link "AdventureWorks home" [ref=f54e35] [cursor=pointer]:
            - /url: ""
          - paragraph [ref=f54e36]: Gear built for the next adventure, wherever it takes you.
          - list "AdventureWorks on social media" [ref=f54e37]:
            - listitem [ref=f54e38]:
              - link "AdventureWorks on Instagram (opens in a new tab)" [ref=f54e39] [cursor=pointer]:
                - /url: https://www.instagram.com/
            - listitem [ref=f54e42]:
              - link "AdventureWorks on Facebook (opens in a new tab)" [ref=f54e43] [cursor=pointer]:
                - /url: https://www.facebook.com/
            - listitem [ref=f54e46]:
              - link "AdventureWorks on X (opens in a new tab)" [ref=f54e47] [cursor=pointer]:
                - /url: https://x.com/
            - listitem [ref=f54e50]:
              - link "AdventureWorks on YouTube (opens in a new tab)" [ref=f54e51] [cursor=pointer]:
                - /url: https://www.youtube.com/
        - navigation "Shop" [ref=f54e54]:
          - heading "Shop" [level=2] [ref=f54e55]
          - list [ref=f54e56]:
            - listitem [ref=f54e57]:
              - link "Shop all" [ref=f54e58] [cursor=pointer]:
                - /url: ""
            - listitem [ref=f54e59]:
              - link "Shopping bag" [ref=f54e60] [cursor=pointer]:
                - /url: cart
            - listitem [ref=f54e61]:
              - link "My orders" [ref=f54e62] [cursor=pointer]:
                - /url: user/orders
            - listitem [ref=f54e63]: New arrivals
            - listitem [ref=f54e64]: Gift cards
        - navigation "Support" [ref=f54e65]:
          - heading "Support" [level=2] [ref=f54e66]
          - list [ref=f54e67]:
            - listitem [ref=f54e68]: Help center
            - listitem [ref=f54e69]: Shipping and returns
            - listitem [ref=f54e70]: Track an order
            - listitem [ref=f54e71]: Size guide
            - listitem [ref=f54e72]: Contact us
        - navigation "Company" [ref=f54e73]:
          - heading "Company" [level=2] [ref=f54e74]
          - list [ref=f54e75]:
            - listitem [ref=f54e76]: Our story
            - listitem [ref=f54e77]: Careers
            - listitem [ref=f54e78]: Sustainability
            - listitem [ref=f54e79]: Store locator
            - listitem [ref=f54e80]: Press
      - generic [ref=f54e81]:
        - paragraph [ref=f54e82]: © 2026 AdventureWorks. All rights reserved.
        - list "Legal" [ref=f54e83]:
          - listitem [ref=f54e84]: Privacy
          - listitem [ref=f54e85]: Terms
          - listitem [ref=f54e86]: Cookies
  - button "Ask the assistant" [ref=f54e87] [cursor=pointer]
```

# Test source

```ts
  201 | 
  202 |   test("Ordering - Orders page lists an order's number", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, testData }) => {
  203 |     const placed = await testData.orders.place();
  204 | 
  205 |     await ordersPage.goto();
  206 | 
  207 |     await ordersPage.verifyPageIsOpen();
  208 |     await expect(ordersPage.order(placed.orderNumber)).toBeVisible();
  209 |   });
  210 | 
  211 |   test("Ordering - Orders page shows an order's date", claims('ORD-READ-ORDERS-ROW', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
  212 |     const placed = await testData.orders.place();
  213 |     const { date } = await orderingApi.getOrder(placed.orderNumber);
  214 |     if (!date) throw new Error(`order ${placed.orderNumber} has no date`);
  215 | 
  216 |     await ordersPage.goto();
  217 | 
  218 |     await ordersPage.verifyPageIsOpen();
  219 |     // The server prints the date in its own culture (eShop sets none), so the order and padding of
  220 |     // year, month and day vary: compare the cell's first three numbers with the API's date.
  221 |     await expect.poll(async () => dateNumbers(await ordersPage.orderDate(placed.orderNumber).innerText()))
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
  282 |   // eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  283 |   // then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event
  284 |   // queue (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by
  285 |   // every order in the pipeline. Five describes let orders run: this one and "Order status over
  286 |   // time, critical" (6 steps together), "Buying, critical" (2 steps), and "orders eShop moves on"
  287 |   // (9 steps) and "the last unit" (4 steps) in `tests/api/ordering.api.spec.ts`, which `pnpm test`
  288 |   // runs at the same time. A full run starts them all at once: 21 steps, so the last can wait
  289 |   // 90 s + 21 × 10 s = 300 s. Other tests' orders stay out of the queue: they are
  290 |   // cancelled while still submitted, when their user is cleaned up.
  291 |   test.describe.configure({ timeout: 420_000 });
  292 |   const STATUS_CHANGE_TIMEOUT = 330_000;
  293 | 
  294 |   test('Ordering - Order for items in stock becomes Paid by itself', claims('ORD-FX-STATUS-TO-PAID', 'ui'), async ({ ordersPage, testData }) => {
  295 |     const placed = await testData.orders.place();
  296 | 
  297 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  298 |     await expect(async () => {
  299 |       await ordersPage.goto();
  300 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
> 301 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
      |        ^ Error: expect(locator).toHaveText(expected) failed
  302 |   });
  303 | 
  304 |   test("Ordering - Open orders page shows an order's new status without a reload", claims('ORD-FX-ORDERS-PAGE-REFRESH', 'ui'), async ({ ordersPage, testData }) => {
  305 |     const placed = await testData.orders.place();
  306 |     await ordersPage.goto();
  307 |     await ordersPage.verifyPageIsOpen();
  308 |     // Precondition: the page was loaded before the status changed.
  309 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  310 | 
  311 |     // The first status after Submitted: set once the grace period ends, ahead of the slow steps.
  312 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.awaitingValidation, { timeout: STATUS_CHANGE_TIMEOUT });
  313 |   });
  314 | 
  315 |   test('Ordering - Open orders page shows Cancelled without a reload when stock is short', claims('ORD-FX-STOCK-REJECTED-REFRESH', 'ui'), async ({ ordersPage, orderingApi, testData }) => {
  316 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  317 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  318 |     await ordersPage.goto();
  319 |     await ordersPage.verifyPageIsOpen();
  320 |     // Precondition: the page was loaded before the status changed.
  321 |     await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.submitted);
  322 | 
  323 |     // Wait for eShop to cancel the order, read through the API, so the page has only the push left.
  324 |     await expect.poll(async () => (await orderingApi.getOrder(placed.orderNumber)).status, { timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] })
  325 |       .toBe(STATUS.cancelled);
  326 |     // Open orders page doesn't show Cancelled when stock is short
  327 |     await knownBug('issue-2026-12-02-11995', async () => {
  328 |       // The web app pushes a status change to an open page as it happens; 10 s leaves room for it.
  329 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 10_000 });
  330 |     });
  331 |   });
  332 | });
  333 | 
  334 | test.describe('Order status over time, critical', { tag: ['@ordering', '@catalog', '@critical'] }, () => {
  335 |   test.use({ user: 'new' });
  336 |   // Same pipeline and budget as "Order status over time" above.
  337 |   test.describe.configure({ timeout: 420_000 });
  338 |   const STATUS_CHANGE_TIMEOUT = 330_000;
  339 | 
  340 |   test('Ordering - Order for more units than in stock is cancelled', claims('ORD-FX-STOCK-REJECTED', 'ui'), async ({ ordersPage, testData }) => {
  341 |     const item = await testData.catalogItems.create({ availableStock: 1 });
  342 |     const placed = await testData.orders.place({ lines: [{ item, quantity: 2 }] });
  343 | 
  344 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  345 |     await expect(async () => {
  346 |       await ordersPage.goto();
  347 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 1_000 });
  348 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  349 |   });
  350 | });
  351 | 
  352 | test.describe('Checkout form, prefilled', { tag: '@ordering' }, () => {
  353 |   // Every test user gets the same default address, so this user gets one of its own: a value the
  354 |   // form could only have taken from this user's profile.
  355 |   const PROFILE: Address = { street: '742 Evergreen Terrace', city: 'Springfield', state: 'OR', zipCode: '97403', country: 'United States' };
  356 | 
  357 |   for (const field of ADDRESS_FIELDS) {
  358 |     const label = CheckoutPage.TEXTS.labels[field];
  359 |     test(`Ordering - Checkout ${label} starts filled from the user's profile`, claims('ORD-UI-CHECKOUT-PREFILLED', 'ui'), async ({ checkoutPage, testData, logInAs }) => {
  360 |       const shopper = await testData.users.create(PROFILE);
  361 |       await logInAs(shopper);
  362 | 
  363 |       await checkoutPage.goto();
  364 | 
  365 |       await checkoutPage.verifyPageIsOpen();
  366 |       await expect(checkoutPage.input(field)).toHaveValue(shopper[PROFILE_FIELD[field]]);
  367 |     });
  368 |   }
  369 | });
  370 | 
  371 | test.describe('Buying, critical', { tag: ['@ordering', '@basket', '@catalog', '@critical'] }, () => {
  372 |   // A user of its own, so the order placed is the user's only one.
  373 |   test.use({ user: 'new' });
  374 |   // Same pipeline and budget as "Order status over time" above; this test's one order takes 2 steps.
  375 |   test.describe.configure({ timeout: 420_000 });
  376 |   const STATUS_CHANGE_TIMEOUT = 330_000;
  377 | 
  378 |   test('Ordering - A customer buys two products: the order is Paid and the stock drops', claims('ORD-FX-BUY-PICKED-PAID', 'ui'), async ({ itemPage, cartPage, checkoutPage, catalogApi, orderingApi, testData }) => {
  379 |     const first = await testData.catalogItems.create({ availableStock: 10 });
  380 |     const second = await testData.catalogItems.create({ availableStock: 10 });
  381 | 
  382 |     await addItemToBag(itemPage, first, 1);
  383 |     await addItemToBag(itemPage, second, 2);
  384 |     await cartPage.goto();
  385 |     await cartPage.verifyPageIsOpen();
  386 |     await cartPage.checkOutLink.click();
  387 |     await checkoutPage.verifyPageIsOpen();
  388 |     const ordersPage = await checkoutPage.placeOrder();
  389 |     const orderNumber = await onlyOrderNumber(orderingApi);
  390 | 
  391 |     const lines = (await orderingApi.getOrder(orderNumber)).orderItems ?? [];
  392 |     expect(lines.map((line) => [line.productName, Number(line.units)]).sort(), 'one order with the two products bought')
  393 |       .toEqual([[first.name, 1], [second.name, 2]].sort());
  394 |     // Reloaded each time, so the test doesn't depend on the page refreshing itself.
  395 |     await expect(async () => {
  396 |       await ordersPage.goto();
  397 |       await expect(ordersPage.orderStatus(orderNumber)).toHaveText(STATUS.paid, { timeout: 1_000 });
  398 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
  399 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  400 |     await expect.poll(async () => [(await catalogApi.getItem(first.id)).availableStock, (await catalogApi.getItem(second.id)).availableStock], {
  401 |       message: '10 in stock each, 1 and 2 bought', timeout: 30_000,
```