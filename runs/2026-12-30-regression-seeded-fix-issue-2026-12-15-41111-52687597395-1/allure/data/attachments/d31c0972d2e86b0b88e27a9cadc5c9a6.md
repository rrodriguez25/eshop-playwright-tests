# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/catalog.ui.spec.ts >> Catalog sort >> Catalog - Sorted by price from low to high, the next page costs at least as much as the page before
- Location: tests/ui/catalog.ui.spec.ts:567:3

# Error details

```
Error: the cheapest product on the page costs at least $449.99

the cheapest product on the page costs at least $449.99

expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 449.99
Received:    49.99

Call Log:
- Timeout 5000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]:
      - link "AdventureWorks home" [ref=e4] [cursor=pointer]:
        - /url: ""
        - img "AdventureWorks" [ref=e5]
      - navigation "Primary" [ref=e6]:
        - link "Shop all" [ref=e7] [cursor=pointer]:
          - /url: ""
      - generic [ref=e8]:
        - link "Sign in" [ref=e9] [cursor=pointer]:
          - /url: user/login?returnUrl=%3Fbrand%3D5%26brand%3D1%26page%3D2
        - link "Shopping bag" [ref=e10] [cursor=pointer]:
          - /url: cart
  - generic [ref=e14]:
    - heading "Ready for a new adventure?" [level=1] [ref=e15]
    - paragraph [ref=e16]: Start the season with the latest in clothing and equipment.
  - main [ref=e17]:
    - generic [ref=e18]:
      - complementary [ref=e19]:
        - group [ref=e20]:
          - generic "Filters 2" [ref=e21] [cursor=pointer]:
            - generic [ref=e22]:
              - text: Filters
              - generic [ref=e23]: "2"
          - generic [ref=e24]:
            - link "Clear all filters" [ref=e25] [cursor=pointer]:
              - /url: http://localhost:5045/
            - generic [ref=e28]:
              - heading "Brand" [level=3] [ref=e29]
              - generic [ref=e30]:
                - link "All 101" [ref=e31] [cursor=pointer]:
                  - /url: http://localhost:5045/
                  - generic [ref=e32]: All
                  - generic [ref=e33]: "101"
                - link "AirStrider 6" [ref=e34] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=9
                  - generic [ref=e35]: AirStrider
                  - generic [ref=e36]: "6"
                - link "B&R 10" [ref=e37] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=1
                  - generic [ref=e38]: B&R
                  - generic [ref=e39]: "10"
                - link "Daybird 10" [ref=e40] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5
                  - generic [ref=e41]: Daybird
                  - generic [ref=e42]: "10"
                - link "Gravitator 11" [ref=e43] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=2
                  - generic [ref=e44]: Gravitator
                  - generic [ref=e45]: "11"
                - link "Green Equipment 7" [ref=e46] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=10
                  - generic [ref=e47]: Green Equipment
                  - generic [ref=e48]: "7"
                - link "Grolltex 5" [ref=e49] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=8
                  - generic [ref=e50]: Grolltex
                  - generic [ref=e51]: "5"
                - link "Legend 8" [ref=e52] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=12
                  - generic [ref=e53]: Legend
                  - generic [ref=e54]: "8"
                - link "Quester 4" [ref=e55] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=4
                  - generic [ref=e56]: Quester
                  - generic [ref=e57]: "4"
                - link "Raptor Elite 11" [ref=e58] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=6
                  - generic [ref=e59]: Raptor Elite
                  - generic [ref=e60]: "11"
                - link "Solstix 9" [ref=e61] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=7
                  - generic [ref=e62]: Solstix
                  - generic [ref=e63]: "9"
                - link "WildRunner 11" [ref=e64] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=3
                  - generic [ref=e65]: WildRunner
                  - generic [ref=e66]: "11"
                - link "XE 3" [ref=e67] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=13
                  - generic [ref=e68]: XE
                  - generic [ref=e69]: "3"
                - link "Zephyr 6" [ref=e70] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&brand=11
                  - generic [ref=e71]: Zephyr
                  - generic [ref=e72]: "6"
            - generic [ref=e73]:
              - heading "Type" [level=3] [ref=e74]
              - generic [ref=e75]:
                - link "All 20" [ref=e76] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1
                  - generic [ref=e77]: All
                  - generic [ref=e78]: "20"
                - link "Bags 3" [ref=e79] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=4
                  - generic [ref=e80]: Bags
                  - generic [ref=e81]: "3"
                - link "Climbing 0" [disabled]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=2
                  - generic: Climbing
                  - generic: "0"
                - link "Cycling 3" [ref=e82] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=8
                  - generic [ref=e83]: Cycling
                  - generic [ref=e84]: "3"
                - link "Footwear 2" [ref=e85] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=1
                  - generic [ref=e86]: Footwear
                  - generic [ref=e87]: "2"
                - link "Jackets 1" [ref=e88] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=6
                  - generic [ref=e89]: Jackets
                  - generic [ref=e90]: "1"
                - link "Navigation 4" [ref=e91] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=7
                  - generic [ref=e92]: Navigation
                  - generic [ref=e93]: "4"
                - link "Ski/boarding 5" [ref=e94] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=3
                  - generic [ref=e95]: Ski/boarding
                  - generic [ref=e96]: "5"
                - link "Trekking 2" [ref=e97] [cursor=pointer]:
                  - /url: http://localhost:5045/?brand=5&brand=1&type=5
                  - generic [ref=e98]: Trekking
                  - generic [ref=e99]: "2"
      - generic [ref=e100]:
        - generic [ref=e101]:
          - paragraph [ref=e102]: 20 products
          - generic [ref=e103]:
            - generic [ref=e104]: Sort
            - 'combobox "Sort Price: Low to High" [ref=e106] [cursor=pointer]':
              - generic [ref=e107]: "Price: Low to High"
        - generic [ref=e110]:
          - link "LumenHead Headlamp Daybird LumenHead Headlamp $49.99" [ref=e112] [cursor=pointer]:
            - /url: item/85
            - generic [ref=e113]:
              - img "LumenHead Headlamp" [ref=e114]
              - generic: Daybird
            - generic [ref=e115]:
              - generic [ref=e116]: LumenHead Headlamp
              - generic [ref=e117]: $49.99
          - link "Traveler's Companion Duffel Bag B&R Traveler's Companion Duffel Bag $79.99" [ref=e119] [cursor=pointer]:
            - /url: item/56
            - generic [ref=e120]:
              - img "Traveler's Companion Duffel Bag" [ref=e121]
              - generic: B&R
            - generic [ref=e122]:
              - generic [ref=e123]: Traveler's Companion Duffel Bag
              - generic [ref=e124]: $79.99
          - link "Midnight Blue Goggles Daybird Midnight Blue Goggles $89.99" [ref=e126] [cursor=pointer]:
            - /url: item/39
            - generic [ref=e127]:
              - img "Midnight Blue Goggles" [ref=e128]
              - generic: Daybird
            - generic [ref=e129]:
              - generic [ref=e130]: Midnight Blue Goggles
              - generic [ref=e131]: $89.99
          - link "Stealth Lite Bike Helmet Daybird Stealth Lite Bike Helmet $89.99" [ref=e133] [cursor=pointer]:
            - /url: item/25
            - generic [ref=e134]:
              - img "Stealth Lite Bike Helmet" [ref=e135]
              - generic: Daybird
            - generic [ref=e136]:
              - generic [ref=e137]: Stealth Lite Bike Helmet
              - generic [ref=e138]: $89.99
          - link "Trailblaze hiking backpack Daybird Trailblaze hiking backpack $89.99" [ref=e140] [cursor=pointer]:
            - /url: item/13
            - generic [ref=e141]:
              - img "Trailblaze hiking backpack" [ref=e142]
              - generic: Daybird
            - generic [ref=e143]:
              - generic [ref=e144]: Trailblaze hiking backpack
              - generic [ref=e145]: $89.99
          - link "Pulse Recon Tactical GPS Watch B&R Pulse Recon Tactical GPS Watch $169.00" [ref=e147] [cursor=pointer]:
            - /url: item/29
            - generic [ref=e148]:
              - img "Pulse Recon Tactical GPS Watch" [ref=e149]
              - generic: B&R
            - generic [ref=e150]:
              - generic [ref=e151]: Pulse Recon Tactical GPS Watch
              - generic [ref=e152]: $169.00
          - link "TrailTracker GPS Watch B&R TrailTracker GPS Watch $199.00" [ref=e154] [cursor=pointer]:
            - /url: item/90
            - generic [ref=e155]:
              - img "TrailTracker GPS Watch" [ref=e156]
              - generic: B&R
            - generic [ref=e157]:
              - generic [ref=e158]: TrailTracker GPS Watch
              - generic [ref=e159]: $199.00
          - link "Raven Swift Snowboard Daybird Raven Swift Snowboard $349.00" [ref=e161] [cursor=pointer]:
            - /url: item/53
            - generic [ref=e162]:
              - img "Raven Swift Snowboard" [ref=e163]
              - generic: Daybird
            - generic [ref=e164]:
              - generic [ref=e165]: Raven Swift Snowboard
              - generic [ref=e166]: $349.00
          - link "Shadow Black Snowboard Daybird Shadow Black Snowboard $379.00" [ref=e168] [cursor=pointer]:
            - /url: item/62
            - generic [ref=e169]:
              - img "Shadow Black Snowboard" [ref=e170]
              - generic: Daybird
            - generic [ref=e171]:
              - generic [ref=e172]: Shadow Black Snowboard
              - generic [ref=e173]: $379.00
        - navigation "Catalog pages" [ref=e174]:
          - link "Previous page" [ref=e175] [cursor=pointer]:
            - /url: http://localhost:5045/?brand=5&brand=1
            - text: Prev
          - generic [ref=e176]:
            - link "1" [ref=e177] [cursor=pointer]:
              - /url: http://localhost:5045/?brand=5&brand=1
            - generic [ref=e178]: "2"
            - link "3" [ref=e179] [cursor=pointer]:
              - /url: http://localhost:5045/?brand=5&brand=1&page=3
          - link "Next page" [ref=e180] [cursor=pointer]:
            - /url: http://localhost:5045/?brand=5&brand=1&page=3
            - text: Next
  - contentinfo [ref=e181]:
    - generic [ref=e182]:
      - generic [ref=e183]:
        - generic [ref=e184]:
          - link "AdventureWorks home" [ref=e185] [cursor=pointer]:
            - /url: ""
          - paragraph [ref=e186]: Gear built for the next adventure, wherever it takes you.
          - list "AdventureWorks on social media" [ref=e187]:
            - listitem [ref=e188]:
              - link "AdventureWorks on Instagram (opens in a new tab)" [ref=e189] [cursor=pointer]:
                - /url: https://www.instagram.com/
            - listitem [ref=e192]:
              - link "AdventureWorks on Facebook (opens in a new tab)" [ref=e193] [cursor=pointer]:
                - /url: https://www.facebook.com/
            - listitem [ref=e196]:
              - link "AdventureWorks on X (opens in a new tab)" [ref=e197] [cursor=pointer]:
                - /url: https://x.com/
            - listitem [ref=e200]:
              - link "AdventureWorks on YouTube (opens in a new tab)" [ref=e201] [cursor=pointer]:
                - /url: https://www.youtube.com/
        - navigation "Shop" [ref=e204]:
          - heading "Shop" [level=2] [ref=e205]
          - list [ref=e206]:
            - listitem [ref=e207]:
              - link "Shop all" [ref=e208] [cursor=pointer]:
                - /url: ""
            - listitem [ref=e209]:
              - link "Shopping bag" [ref=e210] [cursor=pointer]:
                - /url: cart
            - listitem [ref=e211]:
              - link "My orders" [ref=e212] [cursor=pointer]:
                - /url: user/orders
            - listitem [ref=e213]: New arrivals
            - listitem [ref=e214]: Gift cards
        - navigation "Support" [ref=e215]:
          - heading "Support" [level=2] [ref=e216]
          - list [ref=e217]:
            - listitem [ref=e218]: Help center
            - listitem [ref=e219]: Shipping and returns
            - listitem [ref=e220]: Track an order
            - listitem [ref=e221]: Size guide
            - listitem [ref=e222]: Contact us
        - navigation "Company" [ref=e223]:
          - heading "Company" [level=2] [ref=e224]
          - list [ref=e225]:
            - listitem [ref=e226]: Our story
            - listitem [ref=e227]: Careers
            - listitem [ref=e228]: Sustainability
            - listitem [ref=e229]: Store locator
            - listitem [ref=e230]: Press
      - generic [ref=e231]:
        - paragraph [ref=e232]: © 2026 AdventureWorks. All rights reserved.
        - list "Legal" [ref=e233]:
          - listitem [ref=e234]: Privacy
          - listitem [ref=e235]: Terms
          - listitem [ref=e236]: Cookies
  - button "Ask the assistant" [ref=e237] [cursor=pointer]
```

# Test source

```ts
  254 |     });
  255 |   }
  256 | 
  257 |   /**
  258 |    * Asserts the current page lists exactly these products, in any order (the sort control
  259 |    * reorders them in the browser).
  260 |    */
  261 |   async verifyProducts(products: { name: string; brand: string }[]): Promise<void> {
  262 |     await test.step(`Verify the page lists ${products.length} expected products`, async () => {
  263 |       await expect(this.productLinks).toHaveCount(products.length);
  264 |       const occurrences = new Map<string, { name: string; brand: string; count: number }>();
  265 |       for (const product of products) {
  266 |         const key = `${product.name}\u0000${product.brand}`;
  267 |         const seen = occurrences.get(key);
  268 |         occurrences.set(key, { ...product, count: (seen?.count ?? 0) + 1 });
  269 |       }
  270 |       for (const { name, brand, count } of occurrences.values()) {
  271 |         await expect(this.productLink(name, brand), `${name} by ${brand}`).toHaveCount(count);
  272 |       }
  273 |     });
  274 |   }
  275 | 
  276 |   /**
  277 |    * Asserts a product's card shows that item's picture: the picture is named after the product,
  278 |    * comes from the web app's image address for the item id, and has loaded.
  279 |    */
  280 |   async verifyProductPicture(name: string, itemId: number): Promise<void> {
  281 |     await test.step(`Verify the card of ${name} shows the picture of item ${itemId}`, async () => {
  282 |       const picture = this.productLink(name).getByRole('img', { name, exact: true });
  283 |       await expect(picture).toBeVisible();
  284 |       await expect(picture).toHaveAttribute('src', new RegExp(`(^|/)product-images/${itemId}(\\?|$)`));
  285 |       await expect.poll(
  286 |         () => picture.evaluate(image => (image instanceof HTMLImageElement && image.complete ? image.naturalWidth : 0)),
  287 |         { message: `the picture of ${name} has loaded`, timeout: 10_000 },
  288 |       ).toBeGreaterThan(0);
  289 |     });
  290 |   }
  291 | 
  292 |   /** Asserts each brand option shows the count given for it. */
  293 |   async verifyBrandCounts(counts: { name: string; count: number }[]): Promise<void> {
  294 |     await test.step(`Verify the counts of ${counts.length} brands`, async () => {
  295 |       for (const { name, count } of counts) {
  296 |         await expect(this.brandFilter(name)).toHaveAccessibleName(`${name} ${count}`);
  297 |       }
  298 |     });
  299 |   }
  300 | 
  301 |   /** Asserts each type option shows the count given for it. */
  302 |   async verifyTypeCounts(counts: { name: string; count: number }[]): Promise<void> {
  303 |     await test.step(`Verify the counts of ${counts.length} types`, async () => {
  304 |       for (const { name, count } of counts) {
  305 |         await expect(this.typeFilter(name)).toHaveAccessibleName(`${name} ${count}`);
  306 |       }
  307 |     });
  308 |   }
  309 | 
  310 |   /**
  311 |    * Follows a filter option and waits until the catalog shows its result: the address is the
  312 |    * option's link and the filters have been rendered again for it (the option's selected state
  313 |    * flipped). Without that wait, a check could pass on the page before the choice.
  314 |    */
  315 |   private async chooseFilter(option: Locator): Promise<void> {
  316 |     const href = await option.getAttribute('href');
  317 |     if (!href) throw new Error('The filter option has no link');
  318 |     const wasSelected = await option.evaluate(element => element.classList.contains('active'));
  319 |     await option.click();
  320 |     await expect(this.page).toHaveURL(href);
  321 |     // Selection shows only as the "active" class; no attribute or role exposes it.
  322 |     await expect(option).toHaveClass(wasSelected ? /^(?!.*\bactive\b)/ : /\bactive\b/);
  323 |   }
  324 | 
  325 |   /** Reorders the products on the current page. The choice is kept in localStorage across pages. */
  326 |   async sortBy(option: SortOption): Promise<void> {
  327 |     await test.step(`Sort products by ${option}`, async () => {
  328 |       await this.sortCombobox.click();
  329 |       await this.sortListbox.getByRole('option', { name: option, exact: true }).click();
  330 |     });
  331 |   }
  332 | 
  333 |   /** Asserts the sort control shows this option as the chosen one. */
  334 |   async verifySortOrder(option: SortOption): Promise<void> {
  335 |     await test.step(`Verify the sort control shows ${option}`, async () => {
  336 |       await expect(this.sortCombobox).toHaveAccessibleName(`${HomePage.TEXTS.sortLabel} ${option}`);
  337 |     });
  338 |   }
  339 | 
  340 |   /** Asserts the current page shows exactly these product names, in this order. */
  341 |   async verifyProductOrder(names: string[]): Promise<void> {
  342 |     await test.step(`Verify the page shows ${names.length} products in the expected order`, async () => {
  343 |       await expect(this.productNames).toHaveText(names);
  344 |     });
  345 |   }
  346 | 
  347 |   /** Asserts every product on the current page costs at least this much. */
  348 |   async verifyEveryPriceAtLeast(minimum: number): Promise<void> {
  349 |     await test.step(`Verify every product on the page costs at least $${minimum}`, async () => {
  350 |       await expect(this.productPrices, 'the page lists products').not.toHaveCount(0);
  351 |       await expect.poll(
  352 |         async () => Math.min(...parsePrices(await this.productPrices.allTextContents())),
  353 |         { message: `the cheapest product on the page costs at least $${minimum}`, timeout: 5_000 },
> 354 |       ).toBeGreaterThanOrEqual(minimum);
      |         ^ Error: the cheapest product on the page costs at least $449.99
  355 |     });
  356 |   }
  357 | 
  358 |   /** Asserts the count above the grid reads this many products: "1 product", "101 products". */
  359 |   async verifyProductCount(count: number, message?: string): Promise<void> {
  360 |     await test.step(`Verify the catalog counts ${count} products`, async () => {
  361 |       const word = count === 1 ? HomePage.TEXTS.productCount.one : HomePage.TEXTS.productCount.other;
  362 |       await expect(this.productCount, message).toHaveText(`${count} ${word}`);
  363 |     });
  364 |   }
  365 | 
  366 |   /** The number of matching products the catalog shows above the grid ("101 products" is 101). */
  367 |   async productTotal(): Promise<number> {
  368 |     return test.step('Read the number of matching products', async () => {
  369 |       const text = await this.productCount.textContent();
  370 |       const total = Number(text?.match(HomePage.PRODUCT_COUNT_PATTERN)?.[1]);
  371 |       if (!Number.isInteger(total)) throw new Error(`"${text}" is not a product count`);
  372 |       return total;
  373 |     });
  374 |   }
  375 | 
  376 |   /** The highest price among the products on the current page. */
  377 |   async highestPrice(): Promise<number> {
  378 |     return test.step('Read the highest price on the page', async () =>
  379 |       Math.max(...parsePrices(await this.productPrices.allTextContents())),
  380 |     );
  381 |   }
  382 | }
  383 | 
  384 | /** The amounts of prices as the catalog shows them ("$1,299.99" is 1299.99). */
  385 | function parsePrices(texts: string[]): number[] {
  386 |   return texts.map(text => {
  387 |     const amount = Number(text.replace(/[$,\s]/g, ''));
  388 |     if (Number.isNaN(amount)) throw new Error(`"${text}" is not a price`);
  389 |     return amount;
  390 |   });
  391 | }
  392 | 
  393 | /** Matches a filter option's accessible name: its label, a space, then the live count. */
  394 | function filterOptionName(label: string): RegExp {
  395 |   const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  396 |   return new RegExp(`^${escaped} \\d+$`);
  397 | }
  398 | 
```