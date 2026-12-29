# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/ordering.ui.spec.ts >> Buying, critical >> Ordering - A customer buys two products: the order is Paid and the stock drops
- Location: tests/ui/ordering.ui.spec.ts:371:3

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('21', { exact: true }) }).locator('.order-status')
Expected: "Paid"
Received: "Submitted"
Timeout:  1000ms

Call log:
  - Expect "toHaveText" getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('21', { exact: true }) }).locator('.order-status') with timeout 1000ms
  - waiting for getByRole('main').getByRole('list').getByRole('listitem').filter({ has: getByText('21', { exact: true }) }).locator('.order-status')
    11 × locator resolved to <div b-wj5xq5xnn5="" class="order-status">…</div>
       - unexpected value "Submitted"


Call Log:
- Timeout 450000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [active] [ref=f77e1]:
  - banner [ref=f77e2]:
    - generic [ref=f77e3]:
      - link "AdventureWorks home" [ref=f77e4] [cursor=pointer]:
        - /url: ""
        - img "AdventureWorks" [ref=f77e5]
      - navigation "Primary" [ref=f77e6]:
        - link "Shop all" [ref=f77e7] [cursor=pointer]:
          - /url: ""
      - generic [ref=f77e8]:
        - button "Account" [ref=f77e10] [cursor=pointer]
        - link "Shopping bag" [ref=f77e11] [cursor=pointer]:
          - /url: cart
  - heading "Orders" [level=1] [ref=f77e16]
  - main [ref=f77e17]:
    - list [ref=f77e19]:
      - listitem [ref=f77e20]:
        - generic [ref=f77e21]: Number
        - generic [ref=f77e22]: Date
        - generic [ref=f77e23]: Total
        - generic [ref=f77e24]: Status
      - listitem [ref=f77e25]:
        - generic [ref=f77e26]: "21"
        - generic [ref=f77e27]: 12/29/2026 22:11:38
        - generic [ref=f77e28]: $29.97
        - generic [ref=f77e29]: Cancelled
  - contentinfo [ref=f77e31]:
    - generic [ref=f77e32]:
      - generic [ref=f77e33]:
        - generic [ref=f77e34]:
          - link "AdventureWorks home" [ref=f77e35] [cursor=pointer]:
            - /url: ""
          - paragraph [ref=f77e36]: Gear built for the next adventure, wherever it takes you.
          - list "AdventureWorks on social media" [ref=f77e37]:
            - listitem [ref=f77e38]:
              - link "AdventureWorks on Instagram (opens in a new tab)" [ref=f77e39] [cursor=pointer]:
                - /url: https://www.instagram.com/
            - listitem [ref=f77e42]:
              - link "AdventureWorks on Facebook (opens in a new tab)" [ref=f77e43] [cursor=pointer]:
                - /url: https://www.facebook.com/
            - listitem [ref=f77e46]:
              - link "AdventureWorks on X (opens in a new tab)" [ref=f77e47] [cursor=pointer]:
                - /url: https://x.com/
            - listitem [ref=f77e50]:
              - link "AdventureWorks on YouTube (opens in a new tab)" [ref=f77e51] [cursor=pointer]:
                - /url: https://www.youtube.com/
        - navigation "Shop" [ref=f77e54]:
          - heading "Shop" [level=2] [ref=f77e55]
          - list [ref=f77e56]:
            - listitem [ref=f77e57]:
              - link "Shop all" [ref=f77e58] [cursor=pointer]:
                - /url: ""
            - listitem [ref=f77e59]:
              - link "Shopping bag" [ref=f77e60] [cursor=pointer]:
                - /url: cart
            - listitem [ref=f77e61]:
              - link "My orders" [ref=f77e62] [cursor=pointer]:
                - /url: user/orders
            - listitem [ref=f77e63]: New arrivals
            - listitem [ref=f77e64]: Gift cards
        - navigation "Support" [ref=f77e65]:
          - heading "Support" [level=2] [ref=f77e66]
          - list [ref=f77e67]:
            - listitem [ref=f77e68]: Help center
            - listitem [ref=f77e69]: Shipping and returns
            - listitem [ref=f77e70]: Track an order
            - listitem [ref=f77e71]: Size guide
            - listitem [ref=f77e72]: Contact us
        - navigation "Company" [ref=f77e73]:
          - heading "Company" [level=2] [ref=f77e74]
          - list [ref=f77e75]:
            - listitem [ref=f77e76]: Our story
            - listitem [ref=f77e77]: Careers
            - listitem [ref=f77e78]: Sustainability
            - listitem [ref=f77e79]: Store locator
            - listitem [ref=f77e80]: Press
      - generic [ref=f77e81]:
        - paragraph [ref=f77e82]: © 2026 AdventureWorks. All rights reserved.
        - list "Legal" [ref=f77e83]:
          - listitem [ref=f77e84]: Privacy
          - listitem [ref=f77e85]: Terms
          - listitem [ref=f77e86]: Cookies
  - button "Ask the assistant" [ref=f77e87] [cursor=pointer]
```

# Test source

```ts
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
  322 |       await expect(ordersPage.orderStatus(placed.orderNumber)).toHaveText(STATUS.cancelled, { timeout: 10_000 });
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
> 391 |     }).toPass({ timeout: STATUS_CHANGE_TIMEOUT, intervals: [5_000] });
      |        ^ Error: expect(locator).toHaveText(expected) failed
  392 |     // Catalog lowers the stock when it handles the paid event, shortly after the status changes.
  393 |     await expect.poll(async () => [(await catalogApi.getItem(first.id)).availableStock, (await catalogApi.getItem(second.id)).availableStock], {
  394 |       message: '10 in stock each, 1 and 2 bought', timeout: 30_000,
  395 |     }).toEqual([9, 8]);
  396 |   });
  397 | });
  398 | 
```