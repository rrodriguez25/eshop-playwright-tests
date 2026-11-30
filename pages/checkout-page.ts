import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base-page';

/**
 * The checkout page at `/checkout`. It requires login. Mapped only as far as the tests use it so
 * far: that it opened, and placing an order.
 * Source: eShop `src/WebApp/Components/Pages/Checkout/Checkout.razor`.
 */
export class CheckoutPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Checkout',
    placeOrder: 'Place order',
  } as const;

  readonly URL_PATH = '/checkout';
  protected readonly readyIndicator: Locator;
  /** Submits the order with the address the form holds (prefilled from the user's profile). */
  readonly placeOrderButton: Locator;

  constructor(page: Page) {
    super(page);
    // The heading is the header bar's hero title, outside the main landmark.
    this.readyIndicator = page.getByRole('heading', { level: 1, name: CheckoutPage.TEXTS.heading, exact: true });
    this.placeOrderButton = page.getByRole('main').getByRole('button', { name: CheckoutPage.TEXTS.placeOrder });
  }
}
