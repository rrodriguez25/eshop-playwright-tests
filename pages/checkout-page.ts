import { test, type Locator, type Page } from '@playwright/test';
import { BasePage } from './base-page';
import { OrdersPage } from './orders-page';

/** The checkout form's shipping address fields, by label. */
export type AddressField = 'address' | 'city' | 'state' | 'zipCode' | 'country';

/** The shipping address fields, in the form's order. */
export const ADDRESS_FIELDS: readonly AddressField[] = ['address', 'city', 'state', 'zipCode', 'country'];

/** A value for every shipping address field. */
export type ShippingAddress = Record<AddressField, string>;

/**
 * The checkout page at `/checkout`. It requires login. The form starts filled with the address in
 * the user's profile; placing an order posts it with the bag and opens the orders page. Mapped only
 * as far as the tests use it so far: the address fields and their messages, placing an order, and
 * the link back to the bag.
 * Source: eShop `src/WebApp/Components/Pages/Checkout/Checkout.razor`.
 */
export class CheckoutPage extends BasePage {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    heading: 'Checkout',
    placeOrder: 'Place order',
    backToBag: 'Back to the shopping bag',
    labels: {
      address: 'Address',
      city: 'City',
      state: 'State',
      zipCode: 'Zip code',
      country: 'Country',
    },
    /** A blank field's message names the model's property, not the label (`BasketCheckoutInfo.cs`). */
    required: {
      address: 'The Street field is required.',
      city: 'The City field is required.',
      state: 'The State field is required.',
      zipCode: 'The ZipCode field is required.',
      country: 'The Country field is required.',
    },
    cartEmpty: 'Your cart is empty',
  } as const;

  readonly URL_PATH = '/checkout';
  protected readonly readyIndicator: Locator;
  private readonly form: Locator;
  /** Submits the order with the address the form holds. */
  readonly placeOrderButton: Locator;
  readonly backToBagLink: Locator;
  /** Shown in the form's summary when the order is placed with an empty bag. */
  readonly cartEmptyMessage: Locator;

  constructor(page: Page) {
    super(page);
    // The heading is the header bar's hero title, outside the main landmark.
    this.readyIndicator = page.getByRole('heading', { level: 1, name: CheckoutPage.TEXTS.heading, exact: true });
    this.form = page.getByRole('main');
    this.placeOrderButton = this.form.getByRole('button', { name: CheckoutPage.TEXTS.placeOrder });
    this.backToBagLink = this.form.getByRole('link', { name: CheckoutPage.TEXTS.backToBag });
    this.cartEmptyMessage = this.form.getByText(CheckoutPage.TEXTS.cartEmpty);
  }

  /** Replaces the address the form holds with another one. */
  async fillShippingAddress(address: ShippingAddress): Promise<void> {
    await test.step(`Fill shipping address ${address.address}, ${address.city}`, async () => {
      for (const field of ADDRESS_FIELDS) {
        await this.input(field).fill(address[field]);
      }
    });
  }

  /** Places the order with the address the form holds, and waits for the orders page it opens. */
  async placeOrder(): Promise<OrdersPage> {
    return test.step('Place order', async () => {
      await this.placeOrderButton.click();
      const ordersPage = new OrdersPage(this.page);
      await ordersPage.verifyPageIsOpen();
      return ordersPage;
    });
  }

  /** A shipping address field. */
  input(field: AddressField): Locator {
    return this.form.getByLabel(CheckoutPage.TEXTS.labels[field]);
  }

  /**
   * The validation message under a field: an alert inside the field's label, after the input. Each
   * field has one, empty while the field is valid. CSS `label`: the label element itself has no
   * role, and it is what ties the alert to its field.
   */
  fieldMessage(field: AddressField): Locator {
    // `has` matches inside each label, so the input is found from the page, not from `main`.
    const input = this.page.getByLabel(CheckoutPage.TEXTS.labels[field]);
    return this.form.locator('label').filter({ has: input }).getByRole('alert');
  }
}
