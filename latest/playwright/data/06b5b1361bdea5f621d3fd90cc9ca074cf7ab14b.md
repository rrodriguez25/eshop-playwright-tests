# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/ordering.ui.spec.ts >> Placing an order >> Ordering - Clicking Place order twice creates one order
- Location: tests/ui/ordering.ui.spec.ts:179:3

# Error details

```
Error: the user's number of orders

expect(received).toEqual(expected) // deep equality

Expected: 1
Received: 2
```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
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
        - link "Shopping bag" [ref=f1e11] [cursor=pointer]:
          - /url: cart
  - heading "Orders" [level=1] [ref=f1e16]
  - main [ref=f1e17]:
    - list [ref=f1e19]:
      - listitem [ref=f1e20]:
        - generic [ref=f1e21]: Number
        - generic [ref=f1e22]: Date
        - generic [ref=f1e23]: Total
        - generic [ref=f1e24]: Status
      - listitem [ref=f1e25]:
        - generic [ref=f1e26]: "10"
        - generic [ref=f1e27]: 12/29/2026 17:11:49
        - generic [ref=f1e28]: $9.99
        - generic [ref=f1e29]: Cancelled
      - listitem [ref=f1e31]:
        - generic [ref=f1e32]: "16"
        - generic [ref=f1e33]: 12/29/2026 17:11:52
        - generic [ref=f1e34]: $9.99
        - generic [ref=f1e35]: Cancelled
  - contentinfo [ref=f1e37]:
    - generic [ref=f1e38]:
      - generic [ref=f1e39]:
        - generic [ref=f1e40]:
          - link "AdventureWorks home" [ref=f1e41] [cursor=pointer]:
            - /url: ""
          - paragraph [ref=f1e42]: Gear built for the next adventure, wherever it takes you.
          - list "AdventureWorks on social media" [ref=f1e43]:
            - listitem [ref=f1e44]:
              - link "AdventureWorks on Instagram (opens in a new tab)" [ref=f1e45] [cursor=pointer]:
                - /url: https://www.instagram.com/
            - listitem [ref=f1e48]:
              - link "AdventureWorks on Facebook (opens in a new tab)" [ref=f1e49] [cursor=pointer]:
                - /url: https://www.facebook.com/
            - listitem [ref=f1e52]:
              - link "AdventureWorks on X (opens in a new tab)" [ref=f1e53] [cursor=pointer]:
                - /url: https://x.com/
            - listitem [ref=f1e56]:
              - link "AdventureWorks on YouTube (opens in a new tab)" [ref=f1e57] [cursor=pointer]:
                - /url: https://www.youtube.com/
        - navigation "Shop" [ref=f1e60]:
          - heading "Shop" [level=2] [ref=f1e61]
          - list [ref=f1e62]:
            - listitem [ref=f1e63]:
              - link "Shop all" [ref=f1e64] [cursor=pointer]:
                - /url: ""
            - listitem [ref=f1e65]:
              - link "Shopping bag" [ref=f1e66] [cursor=pointer]:
                - /url: cart
            - listitem [ref=f1e67]:
              - link "My orders" [ref=f1e68] [cursor=pointer]:
                - /url: user/orders
            - listitem [ref=f1e69]: New arrivals
            - listitem [ref=f1e70]: Gift cards
        - navigation "Support" [ref=f1e71]:
          - heading "Support" [level=2] [ref=f1e72]
          - list [ref=f1e73]:
            - listitem [ref=f1e74]: Help center
            - listitem [ref=f1e75]: Shipping and returns
            - listitem [ref=f1e76]: Track an order
            - listitem [ref=f1e77]: Size guide
            - listitem [ref=f1e78]: Contact us
        - navigation "Company" [ref=f1e79]:
          - heading "Company" [level=2] [ref=f1e80]
          - list [ref=f1e81]:
            - listitem [ref=f1e82]: Our story
            - listitem [ref=f1e83]: Careers
            - listitem [ref=f1e84]: Sustainability
            - listitem [ref=f1e85]: Store locator
            - listitem [ref=f1e86]: Press
      - generic [ref=f1e87]:
        - paragraph [ref=f1e88]: © 2026 AdventureWorks. All rights reserved.
        - list "Legal" [ref=f1e89]:
          - listitem [ref=f1e90]: Privacy
          - listitem [ref=f1e91]: Terms
          - listitem [ref=f1e92]: Cookies
  - button "Ask the assistant" [ref=f1e93] [cursor=pointer]
```

# Test source

```ts
  1  | import { setTimeout as sleep } from 'node:timers/promises';
  2  | import { expect, test } from '@playwright/test';
  3  | 
  4  | /**
  5  |  * Retrying and polling for actions that can fail for reasons outside the test's control, such as
  6  |  * work eShop finishes in the background.
  7  |  *
  8  |  * Prefer Playwright's own waiting first: web-first assertions, `expect.poll` and
  9  |  * `expect(...).toPass()`. Add a function here only for cases those can't express, such as
  10 |  * retrying an action (not an assertion) with a growing delay.
  11 |  */
  12 | 
  13 | /**
  14 |  * Checks that a value stays `expected` for the whole of `forMs`, reading it every `intervalMs`:
  15 |  * for a test whose outcome is that something does not happen, such as a second order appearing.
  16 |  * Fails on the first read that differs.
  17 |  *
  18 |  * The one allowed fixed wait (conventions §4). Only for asserting that something does not happen;
  19 |  * never to wait for something to happen. The caller says in a comment where `forMs` comes from:
  20 |  * how long eShop takes to produce the unwanted effect when it does, with a margin.
  21 |  */
  22 | export async function expectToStay<T>(
  23 |   read: () => Promise<T>,
  24 |   expected: T,
  25 |   options: { forMs: number; intervalMs?: number; message: string },
  26 | ): Promise<void> {
  27 |   const { forMs, intervalMs = 500, message } = options;
  28 |   await test.step(`Check ${message} stays ${JSON.stringify(expected)} for ${forMs / 1000} s`, async () => {
  29 |     const end = Date.now() + forMs;
  30 |     for (;;) {
  31 |       const actual: unknown = await read();
> 32 |       expect(actual, message).toEqual(expected);
     |                               ^ Error: the user's number of orders
  33 |       const left = end - Date.now();
  34 |       if (left <= 0) return;
  35 |       await sleep(Math.min(intervalMs, left));
  36 |     }
  37 |   });
  38 | }
  39 | 
```