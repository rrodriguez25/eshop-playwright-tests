import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The shopping assistant every web app screen shows: the floating "Ask the assistant" button and
 * the "Shopping assistant" panel it opens. Reached through any page object as `chatbot`.
 *
 * The panel renders in an interactive Blazor circuit with no prerendering, so it appears in the
 * DOM only some time after the page loads; `waitUntilLoaded()` waits for it. Whether it is open
 * is kept per tab in sessionStorage by a client-side script, which also focuses the message box
 * on open and the button on close. While the panel is open the button moves into the panel's
 * header as its avatar (visually only), keeping its name.
 *
 * Source: eShop `src/WebApp/Components/Chatbot/ShowChatbotButton.razor`, `Chatbot.razor`,
 * `src/WebApp/wwwroot/js/chat-dock.js`, `chat-fab.js`.
 */
export class Chatbot {
  /** Text shown on the screen, used by locators and verifications. */
  static readonly TEXTS = {
    askTheAssistant: 'Ask the assistant',
    panel: 'Shopping assistant',
    closeAssistant: 'Close assistant',
    messageBox: 'Message to the shopping assistant',
  } as const;

  /** Opens the panel when it is closed and closes it when it is open; `aria-expanded` reports which. */
  readonly toggleButton: Locator;
  /** Matched while hidden too, so a closed panel can be told apart from one not rendered yet. */
  readonly panel: Locator;
  readonly closeButton: Locator;
  readonly messageBox: Locator;

  constructor(page: Page) {
    // No root locator: the button and the panel's dock are siblings at the end of the layout with
    // no container of their own. While the panel is open the button is only positioned over its
    // header (CSS variables from chat-fab.js); in the DOM it stays outside the panel.
    this.toggleButton = page.getByRole('button', { name: Chatbot.TEXTS.askTheAssistant, exact: true });
    this.panel = page.getByRole('dialog', { name: Chatbot.TEXTS.panel, includeHidden: true });
    this.closeButton = this.panel.getByRole('button', { name: Chatbot.TEXTS.closeAssistant });
    this.messageBox = this.panel.getByRole('textbox', { name: Chatbot.TEXTS.messageBox });
  }

  /** Waits until the panel has rendered (open or closed), so opening it can focus its message box. */
  async waitUntilLoaded(): Promise<void> {
    await test.step('Wait for the assistant to load', async () => {
      await expect(this.panel, 'The assistant panel should render once the page connects').toBeAttached();
    });
  }

  /** Waits for the panel to load, then opens it with "Ask the assistant". */
  async open(): Promise<void> {
    await test.step('Open the assistant', async () => {
      await this.waitUntilLoaded();
      await this.toggleButton.click();
      await expect(this.panel).toBeVisible();
    });
  }

  async verifyOpen(): Promise<void> {
    await test.step('Verify the assistant is open', async () => {
      await expect(this.panel).toBeVisible();
      await expect(this.toggleButton, '"Ask the assistant" should report the panel expanded').toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
  }

  /** Checks "Ask the assistant" names the panel's id in `aria-controls`, so assistive tech links the two. */
  async verifyToggleControlsPanel(): Promise<void> {
    await test.step('Verify "Ask the assistant" controls the assistant panel', async () => {
      const panelId = await this.panel.getAttribute('id');
      if (!panelId) {
        throw new Error(`The "${Chatbot.TEXTS.panel}" panel has no id for a button to reference`);
      }
      await expect(this.toggleButton, `aria-controls should name the panel's id "${panelId}"`).toHaveAttribute(
        'aria-controls',
        panelId,
      );
    });
  }

  /** Checks the panel has rendered but is hidden, and the button reports it collapsed. */
  async verifyClosed(): Promise<void> {
    await test.step('Verify the assistant is closed', async () => {
      await expect(this.panel, 'The assistant panel should be rendered').toBeAttached();
      await expect(this.panel).toBeHidden();
      await expect(this.toggleButton, '"Ask the assistant" should report the panel collapsed').toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });
  }
}
