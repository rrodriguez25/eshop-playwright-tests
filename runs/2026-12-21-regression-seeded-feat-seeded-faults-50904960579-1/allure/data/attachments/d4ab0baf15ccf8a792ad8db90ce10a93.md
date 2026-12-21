# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/basket.ui.spec.ts >> Shopping bag >> Basket - Continue shopping opens the catalog
- Location: tests/ui/basket.ui.spec.ts:125:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('main').locator('.cart-summary').getByRole('link', { name: 'Continue shopping' })

```

# Page snapshot

```yaml
- generic [ref=f1e1]:
  - banner [ref=f1e2]:
    - generic [ref=f1e3]:
      - link "AdventureWorks home" [ref=f1e4] [cursor=pointer]:
        - /url: ""
        - img "AdventureWorks" [ref=f1e5]
      - navigation "Primary" [ref=f1e6]:
        - link "Shop all" [ref=f1e7] [cursor=pointer]:
          - /url: ""
      - generic [ref=f1e8]:
        - button "Account" [ref=f1e10] [cursor=pointer]
        - link "Shopping bag, 1 item" [ref=f1e11] [cursor=pointer]:
          - /url: cart
          - generic [ref=f1e12]: "1"
  - heading "Shopping bag" [active] [level=1] [ref=f1e17]
  - main [ref=f1e18]:
    - generic [ref=f1e19]:
      - generic [ref=f1e20]:
        - generic [ref=f1e21]:
          - generic [ref=f1e22]: Products
          - generic [ref=f1e23]: Quantity
          - generic [ref=f1e24]: Total
        - generic [ref=f1e25]:
          - generic [ref=f1e26]:
            - img "test-item-b7502f3e" [ref=f1e27]
            - generic [ref=f1e28]:
              - paragraph [ref=f1e29]: test-item-b7502f3e
              - paragraph [ref=f1e30]: $9.99
          - generic [ref=f1e32]:
            - button [aria-hidden] [ref=f1e33] [cursor=pointer]: Apply
            - generic [ref=f1e34]:
              - button "Decrease quantity of test-item-b7502f3e" [disabled] [ref=f1e35]
              - spinbutton "Quantity of test-item-b7502f3e" [ref=f1e37]: "1"
              - button "Increase quantity of test-item-b7502f3e" [ref=f1e38] [cursor=pointer]
            - button "Remove test-item-b7502f3e from your bag" [ref=f1e41] [cursor=pointer]:
              - generic [ref=f1e44]: Remove
          - generic [ref=f1e45]: $9.99
      - generic [ref=f1e47]:
        - generic [ref=f1e48]:
          - text: Your shopping bag
          - generic [ref=f1e49]: "1"
        - generic [ref=f1e50]:
          - generic [ref=f1e51]: Total
          - generic [ref=f1e52]: $9.99
        - link "Check out" [ref=f1e53] [cursor=pointer]:
          - /url: checkout
        - link [ref=f1e54] [cursor=pointer]:
          - /url: ""
          - paragraph [ref=f1e55]: Keep shopping
  - contentinfo [ref=f1e56]:
    - generic [ref=f1e57]:
      - generic [ref=f1e58]:
        - generic [ref=f1e59]:
          - link "AdventureWorks home" [ref=f1e60] [cursor=pointer]:
            - /url: ""
          - paragraph [ref=f1e61]: Gear built for the next adventure, wherever it takes you.
          - list "AdventureWorks on social media" [ref=f1e62]:
            - listitem [ref=f1e63]:
              - link "AdventureWorks on Instagram (opens in a new tab)" [ref=f1e64] [cursor=pointer]:
                - /url: https://www.instagram.com/
            - listitem [ref=f1e67]:
              - link "AdventureWorks on Facebook (opens in a new tab)" [ref=f1e68] [cursor=pointer]:
                - /url: https://www.facebook.com/
            - listitem [ref=f1e71]:
              - link "AdventureWorks on X (opens in a new tab)" [ref=f1e72] [cursor=pointer]:
                - /url: https://x.com/
            - listitem [ref=f1e75]:
              - link "AdventureWorks on YouTube (opens in a new tab)" [ref=f1e76] [cursor=pointer]:
                - /url: https://www.youtube.com/
        - navigation "Shop" [ref=f1e79]:
          - heading "Shop" [level=2] [ref=f1e80]
          - list [ref=f1e81]:
            - listitem [ref=f1e82]:
              - link "Shop all" [ref=f1e83] [cursor=pointer]:
                - /url: ""
            - listitem [ref=f1e84]:
              - link "Shopping bag" [ref=f1e85] [cursor=pointer]:
                - /url: cart
            - listitem [ref=f1e86]:
              - link "My orders" [ref=f1e87] [cursor=pointer]:
                - /url: user/orders
            - listitem [ref=f1e88]: New arrivals
            - listitem [ref=f1e89]: Gift cards
        - navigation "Support" [ref=f1e90]:
          - heading "Support" [level=2] [ref=f1e91]
          - list [ref=f1e92]:
            - listitem [ref=f1e93]: Help center
            - listitem [ref=f1e94]: Shipping and returns
            - listitem [ref=f1e95]: Track an order
            - listitem [ref=f1e96]: Size guide
            - listitem [ref=f1e97]: Contact us
        - navigation "Company" [ref=f1e98]:
          - heading "Company" [level=2] [ref=f1e99]
          - list [ref=f1e100]:
            - listitem [ref=f1e101]: Our story
            - listitem [ref=f1e102]: Careers
            - listitem [ref=f1e103]: Sustainability
            - listitem [ref=f1e104]: Store locator
            - listitem [ref=f1e105]: Press
      - generic [ref=f1e106]:
        - paragraph [ref=f1e107]: © 2026 AdventureWorks. All rights reserved.
        - list "Legal" [ref=f1e108]:
          - listitem [ref=f1e109]: Privacy
          - listitem [ref=f1e110]: Terms
          - listitem [ref=f1e111]: Cookies
  - button "Ask the assistant" [ref=f1e112] [cursor=pointer]
```

# Test source

```ts
  31  |   test('Basket - Item page shows how many of the product are in the bag', claims('BSK-WRITE-IN-BAG-NOTICE', 'ui'), async ({ itemPage, testData }) => {
  32  |     const item = await testData.catalogItems.create();
  33  |     await itemPage.goto({ itemId: item.id });
  34  |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  35  |     await itemPage.addToBag(2);
  36  | 
  37  |     await expect(itemPage.inBagNotice).toHaveText(`2 ${ItemPage.TEXTS.inBag} ${ItemPage.TEXTS.shoppingBag}`);
  38  |   });
  39  | 
  40  |   test('Basket - Header names a one-item bag in the singular', claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, testData }) => {
  41  |     const item = await testData.catalogItems.create();
  42  |     await addItemToBag(itemPage, item);
  43  | 
  44  |     await expect(itemPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 1 item`);
  45  |   });
  46  | 
  47  |   test("Basket - Header names the bag's total quantity", claims('BSK-UI-HEADER-COUNT', 'ui'), async ({ itemPage, cartPage, testData }) => {
  48  |     const item = await testData.catalogItems.create();
  49  |     await addItemToBag(itemPage, item);
  50  |     await cartPage.goto();
  51  |     await cartPage.verifyPageIsOpen();
  52  | 
  53  |     await cartPage.setQuantity(item.name, 3);
  54  | 
  55  |     await expect(cartPage.header.shoppingBagLink).toHaveAccessibleName(`${HeaderBar.TEXTS.shoppingBag}, 3 items`);
  56  |   });
  57  | 
  58  |   test("Basket - Line shows the product's name and unit price", claims('BSK-READ-LINE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  59  |     const item = await testData.catalogItems.create({ price: 12.5 });
  60  |     await addItemToBag(itemPage, item);
  61  | 
  62  |     await cartPage.goto();
  63  |     await cartPage.verifyPageIsOpen();
  64  | 
  65  |     await expect(cartPage.item(item.name)).toBeVisible();
  66  |     await expect(cartPage.itemUnitPrice(item.name)).toHaveText('$12.50');
  67  |   });
  68  | 
  69  |   test('Basket - Line total is unit price times quantity', claims('BSK-READ-LINE-TOTAL', 'ui'), async ({ itemPage, cartPage, testData }) => {
  70  |     const item = await testData.catalogItems.create({ price: 12.5 });
  71  |     await addItemToBag(itemPage, item);
  72  |     await cartPage.goto();
  73  |     await cartPage.verifyPageIsOpen();
  74  | 
  75  |     await cartPage.setQuantity(item.name, 3);
  76  | 
  77  |     await expect(cartPage.itemTotal(item.name)).toHaveText('$37.50');
  78  |   });
  79  | 
  80  |   test('Basket - Summary shows the total quantity of all lines', claims('BSK-READ-SUMMARY-QUANTITY', 'ui'), async ({ itemPage, cartPage, testData }) => {
  81  |     const first = await testData.catalogItems.create();
  82  |     const second = await testData.catalogItems.create();
  83  |     await addItemToBag(itemPage, first, 2);
  84  |     await addItemToBag(itemPage, second, 3);
  85  | 
  86  |     await cartPage.goto();
  87  |     await cartPage.verifyPageIsOpen();
  88  | 
  89  |     await expect(cartPage.summaryQuantity).toHaveText('5');
  90  |   });
  91  | 
  92  |   test('Basket - Summary total is the sum of the line totals', claims('BSK-READ-SUMMARY-TOTAL', 'ui'), async ({ itemPage, cartPage, testData }) => {
  93  |     const first = await testData.catalogItems.create({ price: 12.5 });
  94  |     const second = await testData.catalogItems.create({ price: 7.25 });
  95  |     await addItemToBag(itemPage, first, 2);
  96  |     await addItemToBag(itemPage, second, 3);
  97  | 
  98  |     await cartPage.goto();
  99  |     await cartPage.verifyPageIsOpen();
  100 | 
  101 |     // 2 × $12.50 + 3 × $7.25
  102 |     await expect(cartPage.summaryTotal).toHaveText('$46.75');
  103 |   });
  104 | 
  105 |   test("Basket - Empty bag's Start shopping link opens the catalog", claims('BSK-ROUTE-START-SHOPPING', 'ui'), async ({ cartPage, homePage }) => {
  106 |     await cartPage.goto();
  107 |     await cartPage.verifyPageIsOpen();
  108 | 
  109 |     await cartPage.startShoppingLink.click();
  110 | 
  111 |     await homePage.verifyPageIsOpen();
  112 |   });
  113 | 
  114 |   test('Basket - Check out opens the checkout page', claims('BSK-ROUTE-CHECKOUT', 'ui'), async ({ itemPage, cartPage, checkoutPage, testData }) => {
  115 |     const item = await testData.catalogItems.create();
  116 |     await addItemToBag(itemPage, item);
  117 |     await cartPage.goto();
  118 |     await cartPage.verifyPageIsOpen();
  119 | 
  120 |     await cartPage.checkOutLink.click();
  121 | 
  122 |     await checkoutPage.verifyPageIsOpen();
  123 |   });
  124 | 
  125 |   test('Basket - Continue shopping opens the catalog', claims('BSK-ROUTE-CONTINUE', 'ui'), async ({ itemPage, cartPage, homePage, testData }) => {
  126 |     const item = await testData.catalogItems.create();
  127 |     await addItemToBag(itemPage, item);
  128 |     await cartPage.goto();
  129 |     await cartPage.verifyPageIsOpen();
  130 | 
> 131 |     await cartPage.continueShoppingLink.click();
      |                                         ^ Error: locator.click: Test timeout of 30000ms exceeded.
  132 | 
  133 |     await homePage.verifyPageIsOpen();
  134 |   });
  135 | 
  136 |   test('Basket - Adding a product already in the bag raises its quantity, not its lines', claims('BSK-WRITE-ADD-AGAIN', 'ui'), async ({ itemPage, cartPage, testData }) => {
  137 |     const item = await testData.catalogItems.create();
  138 |     await itemPage.goto({ itemId: item.id });
  139 |     await itemPage.verifyPageIsOpen({ itemId: item.id });
  140 |     await itemPage.addToBag(2);
  141 | 
  142 |     await cartPage.goto();
  143 |     await cartPage.verifyPageIsOpen();
  144 | 
  145 |     await expect(cartPage.itemRows).toHaveCount(1);
  146 |     await expect(cartPage.quantityInput(item.name)).toHaveValue('2');
  147 |   });
  148 | 
  149 |   test('Basket - Increase button raises the quantity by 1', claims('BSK-WRITE-INCREASE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  150 |     const item = await testData.catalogItems.create();
  151 |     await addItemToBag(itemPage, item);
  152 |     await cartPage.goto();
  153 |     await cartPage.verifyPageIsOpen();
  154 | 
  155 |     await cartPage.increaseQuantityButton(item.name).click();
  156 | 
  157 |     // The box shows the posted value; the summary is read back from the bag.
  158 |     await expect(cartPage.quantityInput(item.name)).toHaveValue('2');
  159 |     await expect(cartPage.summaryQuantity).toHaveText('2');
  160 |   });
  161 | 
  162 |   test('Basket - Decrease button lowers the quantity by 1', claims('BSK-WRITE-DECREASE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  163 |     const item = await testData.catalogItems.create();
  164 |     await addItemToBag(itemPage, item, 2);
  165 |     await cartPage.goto();
  166 |     await cartPage.verifyPageIsOpen();
  167 | 
  168 |     await cartPage.decreaseQuantityButton(item.name).click();
  169 | 
  170 |     // The box shows the posted value; the summary is read back from the bag.
  171 |     await expect(cartPage.quantityInput(item.name)).toHaveValue('1');
  172 |     await expect(cartPage.summaryQuantity).toHaveText('1');
  173 |   });
  174 | 
  175 |   test('Basket - Decrease button is disabled at quantity 1', claims('BSK-VAL-DECREASE-AT-ONE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  176 |     const item = await testData.catalogItems.create();
  177 |     await addItemToBag(itemPage, item);
  178 | 
  179 |     await cartPage.goto();
  180 |     await cartPage.verifyPageIsOpen();
  181 | 
  182 |     await expect(cartPage.decreaseQuantityButton(item.name)).toBeDisabled();
  183 |   });
  184 | 
  185 |   test('Basket - Typed quantity is kept after reloading the cart', claims('BSK-WRITE-TYPED-QUANTITY', 'ui'), async ({ itemPage, cartPage, testData }) => {
  186 |     const item = await testData.catalogItems.create();
  187 |     await addItemToBag(itemPage, item);
  188 |     await cartPage.goto();
  189 |     await cartPage.verifyPageIsOpen();
  190 | 
  191 |     await cartPage.setQuantity(item.name, 4);
  192 |     await expect(cartPage.summaryQuantity).toHaveText('4');
  193 |     await cartPage.goto();
  194 |     await cartPage.verifyPageIsOpen();
  195 | 
  196 |     await expect(cartPage.quantityInput(item.name)).toHaveValue('4');
  197 |   });
  198 | 
  199 |   // `e` is what a user can type into a number box that isn't a number: the box is then empty.
  200 |   for (const typed of ['0', '-3', 'e']) {
  201 |     test(`Basket - Typed quantity "${typed}" becomes 1`, claims('BSK-VAL-TYPED-BELOW-ONE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  202 |       const item = await testData.catalogItems.create();
  203 |       await addItemToBag(itemPage, item, 2);
  204 |       await cartPage.goto();
  205 |       await cartPage.verifyPageIsOpen();
  206 |       const input = cartPage.quantityInput(item.name);
  207 | 
  208 |       await input.clear();
  209 |       await input.pressSequentially(typed);
  210 |       await input.press('Enter');
  211 | 
  212 |       await expect(input).toHaveValue('1');
  213 |       await expect(cartPage.summaryQuantity).toHaveText('1');
  214 |     });
  215 |   }
  216 | 
  217 |   test('Basket - Remove takes the line out of the bag', claims('BSK-WRITE-REMOVE', 'ui'), async ({ itemPage, cartPage, testData }) => {
  218 |     const kept = await testData.catalogItems.create();
  219 |     const removed = await testData.catalogItems.create();
  220 |     await addItemToBag(itemPage, kept);
  221 |     await addItemToBag(itemPage, removed);
  222 |     await cartPage.goto();
  223 |     await cartPage.verifyPageIsOpen();
  224 | 
  225 |     await cartPage.removeButton(removed.name).click();
  226 | 
  227 |     await expect(cartPage.item(removed.name)).toHaveCount(0);
  228 |     await expect(cartPage.item(kept.name)).toBeVisible();
  229 |   });
  230 | 
  231 |   test('Basket - Removing the last line shows the empty bag', claims('BSK-WRITE-REMOVE-LAST', 'ui'), async ({ itemPage, cartPage, testData }) => {
```