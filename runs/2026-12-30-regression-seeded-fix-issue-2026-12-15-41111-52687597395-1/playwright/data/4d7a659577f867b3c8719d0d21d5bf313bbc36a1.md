# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api/ordering.api.spec.ts >> Ordering API, orders eShop moves on >> Ordering - Order cancelled for lack of stock names the products without stock
- Location: tests/api/ordering.api.spec.ts:401:3

# Error details

```
Error: order 21 should become Cancelled

order 21 should become Cancelled

expect(received).toBe(expected) // Object.is equality

Expected: "Cancelled"
Received: "Submitted"

Call Log:
- Timeout 450000ms exceeded while waiting on the predicate
```

# Test source

```ts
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
  35  | /** The payment token eShop's own checkout sends (`src/WebApp/Services/BasketState.cs:100`); eShop stores no card details. */
  36  | const CHECKOUT_PAYMENT_TOKEN = 'pm_sample_visa';
  37  | 
  38  | /**
  39  |  * Places an order for `buyer` through `ordering`, which must be called as the buyer
  40  |  * (`orderingApi.as(buyer)`). The order is built as the web app's checkout builds it
  41  |  * (`src/WebApp/Services/BasketState.cs:78-105`).
  42  |  *
  43  |  * The API returns no order number, and 200 even when the order isn't created, so the new order is
  44  |  * found by listing the buyer's orders before and after; exactly one must have appeared. Calls for
  45  |  * the same buyer must not overlap, or the two new orders can't be told apart.
  46  |  *
  47  |  * What placing an order sets off in eShop:
  48  |  * - The buyer's bag is emptied (`OrderStartedIntegrationEvent`).
  49  |  * - About a minute later the order leaves "submitted" on its own: the grace period ends, stock is
  50  |  *   checked, then it is paid, or cancelled when stock is short. Assert "submitted" right away, or
  51  |  *   poll for the status a test needs.
  52  |  */
  53  | export async function placeOrder(
  54  |   ordering: OrderingApiService,
  55  |   buyer: TestUser,
  56  |   lines: OrderedLine[],
  57  | ): Promise<PlacedOrder> {
  58  |   const summary = lines.map(line => `${line.quantity} × ${line.item.name}`).join(', ');
  59  |   return test.step(`Place an order for ${buyer.username}: ${summary}`, async () => {
  60  |     const before = new Set((await ordering.getOrders()).map(order => order.orderNumber));
  61  | 
  62  |     await ordering.createOrder(orderRequest(buyer, lines), randomUUID());
  63  | 
  64  |     const added = (await ordering.getOrders()).filter(order => !before.has(order.orderNumber));
  65  |     const [order] = added;
  66  |     if (added.length !== 1 || order === undefined) {
  67  |       throw new Error(`placeOrder: expected 1 new order for ${buyer.username}, found ${added.length}; ` +
  68  |         'eShop answers 200 even when creating the order fails, so check its Ordering API logs');
  69  |     }
  70  |     return {
  71  |       orderNumber: Number(order.orderNumber),
  72  |       total: Number(order.total),
  73  |       status: order.status ?? '',
  74  |       buyer,
  75  |       lines,
  76  |     };
  77  |   });
  78  | }
  79  | 
  80  | /**
  81  |  * How long a test waits for eShop to move its orders on, shared by every describe that lets orders
  82  |  * run, so their budgets can't drift apart. Add a describe's steps here when it lets orders run.
  83  |  *
  84  |  * eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
  85  |  * then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event queue
  86  |  * (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by every
  87  |  * order in the pipeline. The describes that let orders run, all started at once by a full run:
  88  |  * - `tests/api/ordering.api.spec.ts`: "orders eShop moves on" (9 steps: four paid at 2 each, one
  89  |  *   rejected at 1) and "the last unit" (4 steps: both paid, or one paid and one rejected);
  90  |  * - `tests/ui/ordering.ui.spec.ts`: "Order status over time" with "Order status over time,
  91  |  *   critical" (6 steps together) and "Buying, critical" (2 steps);
  92  |  * - `tests/api/webhooks.api.spec.ts`: "order-paid notifications" (12 steps: six paid at 2 each)
  93  |  *   and "order-shipped notifications" (2 steps: one paid).
  94  |  *
  95  |  * 35 steps, so the last order can wait 90 s + 35 × 10 s = 440 s. Other tests' orders stay out of
  96  |  * the queue: they are cancelled while still submitted, when their user is cleaned up.
  97  |  */
  98  | export const ORDER_PIPELINE_TIMEOUT = 450_000;
  99  | 
  100 | /** A test that waits `ORDER_PIPELINE_TIMEOUT`, plus 90 s for its setup and cleanup. */
  101 | export const ORDER_PIPELINE_TEST_TIMEOUT = ORDER_PIPELINE_TIMEOUT + 90_000;
  102 | 
  103 | /**
  104 |  * Waits until the order reaches `status`, read through `ordering` (called as the order's buyer),
  105 |  * checking every 5 s. eShop moves an order on by itself, through a one-minute grace period and
  106 |  * then 10-second steps on one queue shared by every order (see `placeOrder`), so `timeout` must
  107 |  * cover the orders ahead of it.
  108 |  */
  109 | export async function waitForOrderStatus(ordering: OrderingApiService, orderNumber: number, status: string, timeout: number): Promise<void> {
  110 |   await test.step(`Wait for order ${orderNumber} to be ${status}`, async () => {
  111 |     await expect.poll(async () => (await ordering.getOrder(orderNumber)).status, {
  112 |       message: `order ${orderNumber} should become ${status}`,
  113 |       timeout,
  114 |       intervals: [5_000],
> 115 |     }).toBe(status);
      |        ^ Error: order 21 should become Cancelled
  116 |   });
  117 | }
  118 | 
  119 | /** Who an order is for: the user's id, name and shipping address. */
  120 | export type OrderBuyer = Pick<TestUser, 'id' | 'username' | 'street' | 'city' | 'state' | 'zipCode' | 'country'>;
  121 | 
  122 | /**
  123 |  * The body of `POST /api/orders` for `buyer`, built as the web app's checkout builds it
  124 |  * (`src/WebApp/Services/BasketState.cs:92-102`), with its sample payment token.
  125 |  */
  126 | export function orderRequest(buyer: OrderBuyer, lines: OrderedLine[]): CreateOrderRequest {
  127 |   return {
  128 |     userId: buyer.id,
  129 |     userName: buyer.username,
  130 |     buyer: buyer.id,
  131 |     street: buyer.street,
  132 |     city: buyer.city,
  133 |     state: buyer.state,
  134 |     country: buyer.country,
  135 |     zipCode: buyer.zipCode,
  136 |     paymentToken: CHECKOUT_PAYMENT_TOKEN,
  137 |     items: lines.map(({ item, quantity }) => ({
  138 |       id: randomUUID(),
  139 |       productId: item.id,
  140 |       productName: item.name,
  141 |       unitPrice: item.price,
  142 |       quantity,
  143 |     })),
  144 |   };
  145 | }
  146 | 
```