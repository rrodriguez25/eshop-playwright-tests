# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/basket.ui.spec.ts >> Shopping bag >> Basket - Pages still load after a bagged product is deleted from the catalog
- Location: tests/ui/basket.ui.spec.ts:301:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Shopping bag', exact: true, level: 1 })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Shopping bag', exact: true, level: 1 }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Shopping bag', exact: true, level: 1 })

```

# Test source

```ts
  1   | import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
  2   | import { Chatbot } from './components/chatbot';
  3   | import { HeaderBar } from './components/header-bar';
  4   | 
  5   | /** Values for the `:name` placeholders in a page's `URL_PATH`. */
  6   | export type RouteParams = Record<string, string | number>;
  7   | 
  8   | /** `goto()` takes the route parameters when the page has them, and nothing otherwise. */
  9   | type GotoArgs<TParams> = TParams extends RouteParams ? [params: TParams] : [];
  10  | 
  11  | /** `verifyPageIsOpen()` takes the route parameters optionally when the page has them. */
  12  | type VerifyArgs<TParams> = TParams extends RouteParams ? [params?: TParams] : [];
  13  | 
  14  | /**
  15  |  * Base for every page object. A page with route parameters declares their types here:
  16  |  * `class ItemPage extends BasePage<{ itemId: number }>` with `URL_PATH = '/item/:itemId'`.
  17  |  */
  18  | export abstract class BasePage<TParams extends RouteParams | void = void> {
  19  |   /**
  20  |    * This screen's path, relative to the base URL. Route parameters are `:name` placeholders,
  21  |    * such as `/item/:itemId`.
  22  |    */
  23  |   abstract readonly URL_PATH: string;
  24  | 
  25  |   /**
  26  |    * An element that only this page shows once it has rendered, such as its main heading.
  27  |    * `verifyPageIsOpen()` waits for it, so pick one that proves the page is usable.
  28  |    */
  29  |   protected abstract readonly readyIndicator: Locator;
  30  | 
  31  |   /** The top bar every web app screen shows. */
  32  |   readonly header: HeaderBar;
  33  | 
  34  |   /** The shopping assistant's button and panel, which every web app screen shows. */
  35  |   readonly chatbot: Chatbot;
  36  | 
  37  |   protected constructor(protected readonly page: Page) {
  38  |     this.header = new HeaderBar(page);
  39  |     this.chatbot = new Chatbot(page);
  40  |   }
  41  | 
  42  |   /** Opens the page at `URL_PATH`, filled in with the route parameters when the page has them. */
  43  |   async goto(...args: GotoArgs<TParams>): Promise<Response | null> {
  44  |     const path = this.resolvePath(args[0]);
  45  |     return test.step(`Open ${this.constructor.name} at ${path}`, () => this.page.goto(path));
  46  |   }
  47  | 
  48  |   /**
  49  |    * Opens the page like `goto()`, with a query string, such as a catalog filter
  50  |    * (`{ type: 3 }`) or a link that asks for the assistant (`Chatbot.DEEP_LINK_QUERY`). An array
  51  |    * repeats its parameter once per value (`{ brand: [3, 5] }` is `brand=3&brand=5`).
  52  |    */
  53  |   async gotoWithQuery(
  54  |     query: Record<string, string | number | readonly (string | number)[]>,
  55  |     ...args: GotoArgs<TParams>
  56  |   ): Promise<Response | null> {
  57  |     const search = new URLSearchParams(
  58  |       Object.entries(query).flatMap(([key, value]) =>
  59  |         (Array.isArray(value) ? value : [value]).map((one): [string, string] => [key, String(one)]),
  60  |       ),
  61  |     );
  62  |     const path = `${this.resolvePath(args[0])}?${search.toString()}`;
  63  |     return test.step(`Open ${this.constructor.name} at ${path}`, () => this.page.goto(path));
  64  |   }
  65  | 
  66  |   /**
  67  |    * Asserts the browser is on this page: the URL path matches `URL_PATH` and the ready indicator
  68  |    * is visible. With route parameters it checks the exact path; without them, any value.
  69  |    */
  70  |   async verifyPageIsOpen(...args: VerifyArgs<TParams>): Promise<void> {
  71  |     const params = args[0];
  72  |     const expected = params === undefined ? this.pathPattern() : this.resolvePath(params);
  73  |     const label = typeof expected === 'string' ? expected : this.URL_PATH;
  74  |     await test.step(`Verify ${this.constructor.name} is open at ${label}`, async () => {
  75  |       await expect(this.page, `URL path should match ${label}`).toHaveURL(url =>
  76  |         typeof expected === 'string' ? url.pathname === expected : expected.test(url.pathname),
  77  |       );
> 78  |       await expect(this.readyIndicator).toBeVisible();
      |                                         ^ Error: expect(locator).toBeVisible() failed
  79  |     });
  80  |   }
  81  | 
  82  |   /** `URL_PATH` with each `:name` replaced by its value. Throws when a value is missing. */
  83  |   private resolvePath(params: RouteParams | undefined): string {
  84  |     const template = new URL(this.URL_PATH, 'http://placeholder').pathname;
  85  |     return template.replace(/:(\w+)/g, (_, name: string) => {
  86  |       const value = params?.[name];
  87  |       if (value === undefined) {
  88  |         throw new Error(`${this.constructor.name}: missing route parameter "${name}" for ${this.URL_PATH}`);
  89  |       }
  90  |       return encodeURIComponent(String(value));
  91  |     });
  92  |   }
  93  | 
  94  |   /** `URL_PATH` as a pattern where each `:name` matches any single path segment. */
  95  |   private pathPattern(): RegExp {
  96  |     const template = new URL(this.URL_PATH, 'http://placeholder').pathname;
  97  |     const source = template
  98  |       .split(/(:\w+)/)
  99  |       .map(part => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  100 |       .join('');
  101 |     return new RegExp(`^${source}$`);
  102 |   }
  103 | }
  104 | 
```