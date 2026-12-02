import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * The orders page at `/user/orders`. It requires login. Mapped only as far as the tests use it so
 * far: that it opened, and the state with no orders.
 * Source: eShop `src/WebApp/Components/Pages/User/Orders.razor`.
 */
export class OrdersPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Orders',
    noOrders: 'No orders yet',
    startShopping: 'Start shopping',
  } as const;

  readonly URL_PATH = '/user/orders';
  protected readonly readyIndicator: Locator;
  /** Rendered only when the user has no orders. */
  readonly noOrdersHeading: Locator;
  /** Rendered only when the user has no orders; links to the catalog. */
  readonly startShoppingLink: Locator;

  constructor(page: Page) {
    super(page);
    // The heading is the header bar's hero title, outside the main landmark.
    this.readyIndicator = page.getByRole('heading', { level: 1, name: OrdersPage.TEXTS.heading, exact: true });
    const main = page.getByRole('main');
    this.noOrdersHeading = main.getByRole('heading', { name: OrdersPage.TEXTS.noOrders });
    this.startShoppingLink = main.getByRole('link', { name: OrdersPage.TEXTS.startShopping });
  }
}
