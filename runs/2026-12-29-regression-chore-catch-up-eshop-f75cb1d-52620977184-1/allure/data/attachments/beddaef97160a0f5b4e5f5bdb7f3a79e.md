# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/webhooks.api.spec.ts >> Webhooks, order-paid notifications, critical >> Webhooks - An order-paid subscriber receives OrderPaid with its token, the order number, products and units
- Location: tests/api/webhooks.api.spec.ts:300:3

# Error details

```
Error: placeOrder: expected 1 new order for test-user-fe6a2793, found 0; eShop answers 200 even when creating the order fails, so check its Ordering API logs
```

# Test source

```ts
  1   | import { randomUUID } from 'node:crypto';
  2   | import { expect, test } from '@playwright/test';
  3   | import type { CreateOrderRequest, OrderingApiService } from '../../api/ordering-api-service';
  4   | import type { TestUser } from '../setup/test-users';
  5   | import type { CreatedCatalogItem } from './catalog';
  6   | 
  7   | /**
  8   |  * The number of the user's one order, for a test that placed it through the web app, which shows
  9   |  * no order number when placing. Throws unless the user has exactly one order.
  10  |  */
  11  | export async function onlyOrderNumber(ordering: OrderingApiService): Promise<number> {
  12  |   const orders = await ordering.getOrders();
  13  |   const [order] = orders;
  14  |   if (orders.length !== 1 || !order) {
  15  |     throw new Error(`onlyOrderNumber: expected the user to have one order, found ${orders.length}`);
  16  |   }
  17  |   return Number(order.orderNumber);
  18  | }
  19  | 
  20  | export interface OrderedLine {
  21  |   item: CreatedCatalogItem;
  22  |   quantity: number;
  23  | }
  24  | 
  25  | export interface PlacedOrder {
  26  |   orderNumber: number;
  27  |   /** As the Ordering API reports it: the sum of units times unit price over the lines. */
  28  |   total: number;
  29  |   /** The status right after placing ("submitted"). It moves on by itself: see `placeOrder`. */
  30  |   status: string;
  31  |   buyer: TestUser;
  32  |   lines: OrderedLine[];
  33  | }
  34  | 
  35  | /** The card details eShop's own checkout sends (`src/WebApp/Services/BasketState.cs:92-97`). */
  36  | const CHECKOUT_CARD = {
  37  |   cardNumber: '1111222233334444',
  38  |   cardHolderName: 'TESTUSER',
  39  |   cardSecurityNumber: '111',
  40  |   cardTypeId: 1,
  41  | } as const;
  42  | 
  43  | /**
  44  |  * Places an order for `buyer` through `ordering`, which must be called as the buyer
  45  |  * (`orderingApi.as(buyer)`). The order is built as the web app's checkout builds it
  46  |  * (`src/WebApp/Services/BasketState.cs:78-109`).
  47  |  *
  48  |  * The API returns no order number, and 200 even when the order isn't created, so the new order is
  49  |  * found by listing the buyer's orders before and after; exactly one must have appeared. Calls for
  50  |  * the same buyer must not overlap, or the two new orders can't be told apart.
  51  |  *
  52  |  * What placing an order sets off in eShop:
  53  |  * - The buyer's bag is emptied (`OrderStartedIntegrationEvent`).
  54  |  * - About a minute later the order leaves "submitted" on its own: the grace period ends, stock is
  55  |  *   checked, then it is paid, or cancelled when stock is short. Assert "submitted" right away, or
  56  |  *   poll for the status a test needs.
  57  |  */
  58  | export async function placeOrder(
  59  |   ordering: OrderingApiService,
  60  |   buyer: TestUser,
  61  |   lines: OrderedLine[],
  62  | ): Promise<PlacedOrder> {
  63  |   const summary = lines.map(line => `${line.quantity} × ${line.item.name}`).join(', ');
  64  |   return test.step(`Place an order for ${buyer.username}: ${summary}`, async () => {
  65  |     const before = new Set((await ordering.getOrders()).map(order => order.orderNumber));
  66  | 
  67  |     await ordering.createOrder(orderRequest(buyer, lines), randomUUID());
  68  | 
  69  |     const added = (await ordering.getOrders()).filter(order => !before.has(order.orderNumber));
  70  |     const [order] = added;
  71  |     if (added.length !== 1 || order === undefined) {
> 72  |       throw new Error(`placeOrder: expected 1 new order for ${buyer.username}, found ${added.length}; ` +
      |             ^ Error: placeOrder: expected 1 new order for test-user-fe6a2793, found 0; eShop answers 200 even when creating the order fails, so check its Ordering API logs
  73  |         'eShop answers 200 even when creating the order fails, so check its Ordering API logs');
  74  |     }
  75  |     return {
  76  |       orderNumber: Number(order.orderNumber),
  77  |       total: Number(order.total),
  78  |       status: order.status ?? '',
  79  |       buyer,
  80  |       lines,
  81  |     };
  82  |   });
  83  | }
  84  | 
  85  | /**
  86  |  * How long a test waits for eShop to move its orders on, shared by every describe that lets orders
  87  |  * run, so their budgets can't drift apart. Add a describe's steps here when it lets orders run.
  88  |  *
  89  |  * eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  90  |  * then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event queue
  91  |  * (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by every
  92  |  * order in the pipeline. The describes that let orders run, all started at once by a full run:
  93  |  * - `tests/api/ordering.api.spec.ts`: "orders eShop moves on" (9 steps: four paid at 2 each, one
  94  |  *   rejected at 1) and "the last unit" (4 steps: both paid, or one paid and one rejected);
  95  |  * - `tests/ui/ordering.ui.spec.ts`: "Order status over time" with "Order status over time,
  96  |  *   critical" (6 steps together) and "Buying, critical" (2 steps);
  97  |  * - `tests/api/webhooks.api.spec.ts`: "order-paid notifications" (12 steps: six paid at 2 each)
  98  |  *   and "order-shipped notifications" (2 steps: one paid).
  99  |  *
  100 |  * 35 steps, so the last order can wait 90 s + 35 × 10 s = 440 s. Other tests' orders stay out of
  101 |  * the queue: they are cancelled while still submitted, when their user is cleaned up.
  102 |  */
  103 | export const ORDER_PIPELINE_TIMEOUT = 450_000;
  104 | 
  105 | /** A test that waits `ORDER_PIPELINE_TIMEOUT`, plus 90 s for its setup and cleanup. */
  106 | export const ORDER_PIPELINE_TEST_TIMEOUT = ORDER_PIPELINE_TIMEOUT + 90_000;
  107 | 
  108 | /**
  109 |  * Waits until the order reaches `status`, read through `ordering` (called as the order's buyer),
  110 |  * checking every 5 s. eShop moves an order on by itself, through a one-minute grace period and
  111 |  * then 10-second steps on one queue shared by every order (see `placeOrder`), so `timeout` must
  112 |  * cover the orders ahead of it.
  113 |  */
  114 | export async function waitForOrderStatus(ordering: OrderingApiService, orderNumber: number, status: string, timeout: number): Promise<void> {
  115 |   await test.step(`Wait for order ${orderNumber} to be ${status}`, async () => {
  116 |     await expect.poll(async () => (await ordering.getOrder(orderNumber)).status, {
  117 |       message: `order ${orderNumber} should become ${status}`,
  118 |       timeout,
  119 |       intervals: [5_000],
  120 |     }).toBe(status);
  121 |   });
  122 | }
  123 | 
  124 | /** Who an order is for: the user's id, name and shipping address. */
  125 | export type OrderBuyer = Pick<TestUser, 'id' | 'username' | 'street' | 'city' | 'state' | 'zipCode' | 'country'>;
  126 | 
  127 | /**
  128 |  * The body of `POST /api/orders` for `buyer`, built as the web app's checkout builds it
  129 |  * (`src/WebApp/Services/BasketState.cs:78-109`): eShop's test card, expiring a year from now.
  130 |  */
  131 | export function orderRequest(buyer: OrderBuyer, lines: OrderedLine[]): CreateOrderRequest {
  132 |   const cardExpiration = new Date();
  133 |   cardExpiration.setFullYear(cardExpiration.getFullYear() + 1);
  134 |   return {
  135 |     userId: buyer.id,
  136 |     userName: buyer.username,
  137 |     buyer: buyer.id,
  138 |     street: buyer.street,
  139 |     city: buyer.city,
  140 |     state: buyer.state,
  141 |     country: buyer.country,
  142 |     zipCode: buyer.zipCode,
  143 |     ...CHECKOUT_CARD,
  144 |     cardExpiration: cardExpiration.toISOString(),
  145 |     items: lines.map(({ item, quantity }) => ({
  146 |       id: randomUUID(),
  147 |       productId: item.id,
  148 |       productName: item.name,
  149 |       unitPrice: item.price,
  150 |       quantity,
  151 |     })),
  152 |   };
  153 | }
  154 | 
```