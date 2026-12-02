import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * The orders page at `/user/orders`. It requires login. Lists the user's orders, one row each with
 * number, date, total and status, under a header row; a user with none sees "No orders yet". The
 * page refreshes itself when an order's status changes, except when an order is cancelled for lack
 * of stock (issue-2026-12-02-11995). Mapped only as far as the tests use it so far: the rows'
 * number, date, total and status, and the state with no orders.
 * Source: eShop `src/WebApp/Components/Pages/User/Orders.razor`.
 */
export class OrdersPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Orders',
    noOrders: 'No orders yet',
    startShopping: 'Start shopping',
    /** An order's status as the page shows it: eShop's status name (`Orders.razor:52`). */
    status: {
      submitted: 'Submitted',
      awaitingValidation: 'AwaitingValidation',
      paid: 'Paid',
      cancelled: 'Cancelled',
    },
  } as const;

  readonly URL_PATH = '/user/orders';
  protected readonly readyIndicator: Locator;
  /** Rendered only when the user has no orders. */
  readonly noOrdersHeading: Locator;
  /** Rendered only when the user has no orders; links to the catalog. */
  readonly startShoppingLink: Locator;
  private readonly list: Locator;

  constructor(page: Page) {
    super(page);
    // The heading is the header bar's hero title, outside the main landmark.
    this.readyIndicator = page.getByRole('heading', { level: 1, name: OrdersPage.TEXTS.heading, exact: true });
    const main = page.getByRole('main');
    this.noOrdersHeading = main.getByRole('heading', { name: OrdersPage.TEXTS.noOrders });
    this.startShoppingLink = main.getByRole('link', { name: OrdersPage.TEXTS.startShopping });
    this.list = main.getByRole('list');
  }

  /** The row for one order, found by its number. */
  order(orderNumber: number): Locator {
    return this.list.getByRole('listitem').filter({ has: this.page.getByText(String(orderNumber), { exact: true }) });
  }

  /** An order's date and time. CSS: the row's cells have no role or label. */
  orderDate(orderNumber: number): Locator {
    return this.order(orderNumber).locator('.order-date');
  }

  /** An order's total, such as `$27.00`. CSS: the row's cells have no role or label. */
  orderTotal(orderNumber: number): Locator {
    return this.order(orderNumber).locator('.order-total');
  }

  /** An order's status, such as `Submitted`. CSS: the row's cells have no role or label. */
  orderStatus(orderNumber: number): Locator {
    return this.order(orderNumber).locator('.order-status');
  }
}
