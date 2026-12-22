import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { CreateOrderRequest, OrderingApiService } from '../../api/ordering-api-service';
import type { TestUser } from '../setup/test-users';
import type { CreatedCatalogItem } from './catalog';

/**
 * The number of the user's one order, for a test that placed it through the web app, which shows
 * no order number when placing. Throws unless the user has exactly one order.
 */
export async function onlyOrderNumber(ordering: OrderingApiService): Promise<number> {
  const orders = await ordering.getOrders();
  const [order] = orders;
  if (orders.length !== 1 || !order) {
    throw new Error(`onlyOrderNumber: expected the user to have one order, found ${orders.length}`);
  }
  return Number(order.orderNumber);
}

export interface OrderedLine {
  item: CreatedCatalogItem;
  quantity: number;
}

export interface PlacedOrder {
  orderNumber: number;
  /** As the Ordering API reports it: the sum of units times unit price over the lines. */
  total: number;
  /** The status right after placing ("submitted"). It moves on by itself: see `placeOrder`. */
  status: string;
  buyer: TestUser;
  lines: OrderedLine[];
}

/** The card details eShop's own checkout sends (`src/WebApp/Services/BasketState.cs:92-97`). */
const CHECKOUT_CARD = {
  cardNumber: '1111222233334444',
  cardHolderName: 'TESTUSER',
  cardSecurityNumber: '111',
  cardTypeId: 1,
} as const;

/**
 * Places an order for `buyer` through `ordering`, which must be called as the buyer
 * (`orderingApi.as(buyer)`). The order is built as the web app's checkout builds it
 * (`src/WebApp/Services/BasketState.cs:78-109`).
 *
 * The API returns no order number, and 200 even when the order isn't created, so the new order is
 * found by listing the buyer's orders before and after; exactly one must have appeared. Calls for
 * the same buyer must not overlap, or the two new orders can't be told apart.
 *
 * What placing an order sets off in eShop:
 * - The buyer's bag is emptied (`OrderStartedIntegrationEvent`).
 * - About a minute later the order leaves "submitted" on its own: the grace period ends, stock is
 *   checked, then it is paid, or cancelled when stock is short. Assert "submitted" right away, or
 *   poll for the status a test needs.
 */
export async function placeOrder(
  ordering: OrderingApiService,
  buyer: TestUser,
  lines: OrderedLine[],
): Promise<PlacedOrder> {
  const summary = lines.map(line => `${line.quantity} × ${line.item.name}`).join(', ');
  return test.step(`Place an order for ${buyer.username}: ${summary}`, async () => {
    const before = new Set((await ordering.getOrders()).map(order => order.orderNumber));

    await ordering.createOrder(orderRequest(buyer, lines), randomUUID());

    const added = (await ordering.getOrders()).filter(order => !before.has(order.orderNumber));
    const [order] = added;
    if (added.length !== 1 || order === undefined) {
      throw new Error(`placeOrder: expected 1 new order for ${buyer.username}, found ${added.length}; ` +
        'eShop answers 200 even when creating the order fails, so check its Ordering API logs');
    }
    return {
      orderNumber: Number(order.orderNumber),
      total: Number(order.total),
      status: order.status ?? '',
      buyer,
      lines,
    };
  });
}

/**
 * How long a test waits for eShop to move its orders on, shared by every describe that lets orders
 * run, so their budgets can't drift apart. Add a describe's steps here when it lets orders run.
 *
 * eShop moves an order on by itself: a one-minute grace period checked every 30 s (up to 90 s),
 * then each stock-confirmed, stock-rejected and paid step takes 10 s on Ordering's one event queue
 * (`src/Ordering.API/Application/Commands/Set…OrderStatusCommandHandler.cs:22`), shared by every
 * order in the pipeline. The describes that let orders run, all started at once by a full run:
 * - `tests/api/ordering.api.spec.ts`: "orders eShop moves on" (9 steps: four paid at 2 each, one
 *   rejected at 1) and "the last unit" (4 steps: both paid, or one paid and one rejected);
 * - `tests/ui/ordering.ui.spec.ts`: "Order status over time" with "Order status over time,
 *   critical" (6 steps together) and "Buying, critical" (2 steps);
 * - `tests/api/webhooks.api.spec.ts`: "order-paid notifications" (12 steps: six paid at 2 each)
 *   and "order-shipped notifications" (2 steps: one paid).
 *
 * 35 steps, so the last order can wait 90 s + 35 × 10 s = 440 s. Other tests' orders stay out of
 * the queue: they are cancelled while still submitted, when their user is cleaned up.
 */
export const ORDER_PIPELINE_TIMEOUT = 450_000;

/** A test that waits `ORDER_PIPELINE_TIMEOUT`, plus 90 s for its setup and cleanup. */
export const ORDER_PIPELINE_TEST_TIMEOUT = ORDER_PIPELINE_TIMEOUT + 90_000;

/**
 * Waits until the order reaches `status`, read through `ordering` (called as the order's buyer),
 * checking every 5 s. eShop moves an order on by itself, through a one-minute grace period and
 * then 10-second steps on one queue shared by every order (see `placeOrder`), so `timeout` must
 * cover the orders ahead of it.
 */
export async function waitForOrderStatus(ordering: OrderingApiService, orderNumber: number, status: string, timeout: number): Promise<void> {
  await test.step(`Wait for order ${orderNumber} to be ${status}`, async () => {
    await expect.poll(async () => (await ordering.getOrder(orderNumber)).status, {
      message: `order ${orderNumber} should become ${status}`,
      timeout,
      intervals: [5_000],
    }).toBe(status);
  });
}

/** Who an order is for: the user's id, name and shipping address. */
export type OrderBuyer = Pick<TestUser, 'id' | 'username' | 'street' | 'city' | 'state' | 'zipCode' | 'country'>;

/**
 * The body of `POST /api/orders` for `buyer`, built as the web app's checkout builds it
 * (`src/WebApp/Services/BasketState.cs:78-109`): eShop's test card, expiring a year from now.
 */
export function orderRequest(buyer: OrderBuyer, lines: OrderedLine[]): CreateOrderRequest {
  const cardExpiration = new Date();
  cardExpiration.setFullYear(cardExpiration.getFullYear() + 1);
  return {
    userId: buyer.id,
    userName: buyer.username,
    buyer: buyer.id,
    street: buyer.street,
    city: buyer.city,
    state: buyer.state,
    country: buyer.country,
    zipCode: buyer.zipCode,
    ...CHECKOUT_CARD,
    cardExpiration: cardExpiration.toISOString(),
    items: lines.map(({ item, quantity }) => ({
      id: randomUUID(),
      productId: item.id,
      productName: item.name,
      unitPrice: item.price,
      quantity,
    })),
  };
}
