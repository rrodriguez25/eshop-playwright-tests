import { expect, test, type Locator, type Page } from '@playwright/test';

/** The panel's position (its top-left corner in the window) and size, in pixels. */
export interface PanelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const PANEL_BOX_KEYS = ['x', 'y', 'width', 'height'] as const;

/** A resize grip: an edge (`n`, `e`, `s`, `w`) or a corner (`nw`, `ne`, `sw`, `se`) of the panel. */
export type ResizeGrip = 'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

/**
 * The shopping assistant every web app screen shows: the floating "Ask the assistant" button and
 * the "Shopping assistant" panel it opens. Reached through any page object as `chatbot`.
 *
 * The panel renders in an interactive Blazor circuit with no prerendering, so it appears in the
 * DOM only some time after the page loads; `waitUntilLoaded()` waits for it. Whether it is open
 * is kept per tab in sessionStorage by a client-side script, which also focuses the message box
 * on open and the button on close. While the panel is open the button moves into the panel's
 * header as its avatar (visually only), keeping its name. Wide view, and the position and size the
 * user dragged or resized it to, are kept in localStorage, so they survive a reload and apply in
 * every tab. Dragging and resizing work in windows wider than 768px only.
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
    toggleWideView: 'Toggle wide view',
    messageBox: 'Message to the shopping assistant',
    sendMessage: 'Send message',
    notSwitchedOn: "Assistant isn't switched on",
    howToSwitchOn:
      'Turn on Microsoft Foundry (UseFoundry=true in the AppHost) or enable Ollama for local AI, then reopen this panel.',
  } as const;

  /**
   * The query parameter that makes a link to any web app page open it with the assistant open.
   * chat-dock.js opens the panel, then removes the parameter from the address without a reload.
   */
  static readonly DEEP_LINK_QUERY = { chat: 'true' } as const;

  /**
   * The open panel's width in pixels, in a window wider than 768px whose width doesn't limit the
   * wide view (over 688px): the dock is 24rem, or 40rem in wide view, and the panel adds its 1px
   * border on each side. Source: eShop `ShowChatbotButton.razor.css` (`.chatbot-dock`,
   * `.chatbot-dock.is-wide`), `Chatbot.razor.css` (`.floating-pane`).
   */
  static readonly PANEL_WIDTHS = { normal: 386, wide: 642 } as const;

  /**
   * The gap chat-dock.js keeps between the panel's dock and each edge of the window while it is
   * dragged (`EDGE`). Source: eShop `src/WebApp/wwwroot/js/chat-dock.js`.
   */
  static readonly WINDOW_GAP_PX = 8;

  /**
   * How much wider and taller the panel's box is than its dock's: the panel's 1px border on each
   * side sits outside the dock, so the panel starts at the dock's left and top and overhangs its
   * right and bottom by 2px. Source: eShop `Chatbot.razor.css` (`.floating-pane`).
   */
  static readonly BORDER_BOX_PX = 2;

  /**
   * The smallest panel box a resize leaves: chat-dock.js stops the dock at 320 by 380 pixels
   * (`MIN_W`, `MIN_H`), but the dock's own CSS minimum height of 24rem (384px) wins over 380,
   * and the panel adds its border. Source: eShop `chat-dock.js`, `ShowChatbotButton.razor.css`
   * (`.chatbot-dock`).
   */
  static readonly PANEL_MIN_SIZE = { width: 322, height: 386 } as const;

  /** How far a measured position or size may be from the expected one (`PANEL_WIDTHS` too), for subpixel rounding. */
  static readonly GEOMETRY_TOLERANCE_PX = 1;

  /** Opens the panel when it is closed and closes it when it is open; `aria-expanded` reports which. */
  readonly toggleButton: Locator;
  /** Matched while hidden too, so a closed panel can be told apart from one not rendered yet. */
  readonly panel: Locator;
  /** The panel's header: its title, the wide-view toggle and the close button. Also its drag handle. */
  readonly header: Locator;
  readonly closeButton: Locator;
  /** Switches the panel between its normal and wide sizes; `aria-pressed` reports wide. Hidden in windows 768px wide or narrower. */
  readonly wideViewToggle: Locator;
  readonly messageBox: Locator;
  /** Disabled while no AI provider is configured. */
  readonly sendButton: Locator;
  /** The missing-configuration notice's title. Rendered only when no AI provider is configured. */
  readonly notSwitchedOnNotice: Locator;
  /** The notice's instructions for switching an AI provider on; same condition as its title. */
  readonly howToSwitchOnNotice: Locator;

  constructor(private readonly page: Page) {
    // No root locator: the button and the panel's dock are siblings at the end of the layout with
    // no container of their own. While the panel is open the button is only positioned over its
    // header (CSS variables from chat-fab.js); in the DOM it stays outside the panel.
    this.toggleButton = page.getByRole('button', { name: Chatbot.TEXTS.askTheAssistant, exact: true });
    this.panel = page.getByRole('dialog', { name: Chatbot.TEXTS.panel, includeHidden: true });
    this.header = this.panel.getByRole('banner');
    this.closeButton = this.panel.getByRole('button', { name: Chatbot.TEXTS.closeAssistant });
    this.wideViewToggle = this.panel.getByRole('button', { name: Chatbot.TEXTS.toggleWideView });
    this.messageBox = this.panel.getByRole('textbox', { name: Chatbot.TEXTS.messageBox });
    this.sendButton = this.panel.getByRole('button', { name: Chatbot.TEXTS.sendMessage });
    this.notSwitchedOnNotice = this.panel.getByText(Chatbot.TEXTS.notSwitchedOn);
    this.howToSwitchOnNotice = this.panel.getByText(Chatbot.TEXTS.howToSwitchOn);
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

  /** Switches the open panel to wide view and waits until it has finished widening. */
  async widen(): Promise<void> {
    await test.step('Widen the assistant', async () => {
      await this.wideViewToggle.click();
      await expect(this.wideViewToggle).toHaveAttribute('aria-pressed', 'true');
      await this.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);
    });
  }

  /**
   * Checks the panel's rendered width, read from its bounding box, is `width` within
   * `GEOMETRY_TOLERANCE_PX`. Polls, because opening the panel and changing its size both animate.
   */
  async verifyPanelWidth(width: number): Promise<void> {
    await test.step(`Verify the assistant is ${width}px wide`, async () => {
      await expect
        .poll(
          async () => {
            const box = await this.panel.boundingBox();
            return box ? Math.abs(box.width - width) : Number.POSITIVE_INFINITY;
          },
          { message: `The assistant panel should be ${width}px wide (±${Chatbot.GEOMETRY_TOLERANCE_PX}px)` },
        )
        .toBeLessThanOrEqual(Chatbot.GEOMETRY_TOLERANCE_PX);
    });
  }

  /**
   * The open panel's position and size in the window, once it has stopped moving: opening it
   * animates, so the box is read until two reads in a row agree.
   */
  async readPanelBox(): Promise<PanelBox> {
    return test.step("Read the assistant's position and size", async () => {
      // Every read is kept, so the box returned has the type TypeScript sees: a variable assigned
      // inside the poll's callback would still read as null to it after the poll.
      const reads: (PanelBox | null)[] = [];
      await expect
        .poll(
          async () => {
            reads.push(await this.panel.boundingBox());
            const [previous, current] = reads.slice(-2);
            return current !== null && current !== undefined && JSON.stringify(current) === JSON.stringify(previous);
          },
          { message: 'The assistant panel should be visible and stop moving' },
        )
        .toBe(true);
      const current = reads.at(-1);
      if (!current) {
        throw new Error(`The "${Chatbot.TEXTS.panel}" panel has no position: it isn't visible`);
      }
      return current;
    });
  }

  /**
   * Drags the open panel by its header: presses the mouse in the header's middle, moves it by
   * `dx` and `dy` (which may end outside the window) and lets go.
   */
  async dragHeaderBy(dx: number, dy: number): Promise<void> {
    await test.step(`Drag the assistant by its header ${dx}px across and ${dy}px down`, async () => {
      await this.dragBy(this.header, dx, dy);
    });
  }

  /** Resizes the open panel by dragging the grip on one of its edges or corners by `dx` and `dy`. */
  async resizeBy(grip: ResizeGrip, dx: number, dy: number): Promise<void> {
    await test.step(`Resize the assistant from its ${grip} grip ${dx}px across and ${dy}px down`, async () => {
      await this.dragBy(this.resizeGrip(grip), dx, dy);
    });
  }

  /**
   * The resize grip on one edge (`n`, `e`, `s`, `w`) or corner (`nw`, `ne`, `sw`, `se`) of the
   * panel. Shown in windows wider than 768px.
   */
  resizeGrip(grip: ResizeGrip): Locator {
    // CSS: the grips are empty aria-hidden strips with no role, name or text; chat-dock.js finds
    // them by this attribute too. Source: eShop `Chatbot.razor` (`data-chat-resize`).
    return this.panel.locator(`[data-chat-resize="${grip}"]`);
  }

  /**
   * Checks the open panel's box matches `expected` within `GEOMETRY_TOLERANCE_PX` on each value
   * given. Polls, because opening the panel animates.
   */
  async verifyPanelBox(expected: Partial<PanelBox>): Promise<void> {
    await test.step(`Verify the assistant's box is ${JSON.stringify(expected)}`, async () => {
      await expect
        .poll(
          async () => {
            const box = await this.panel.boundingBox();
            if (!box) {
              return ['the panel is not visible'];
            }
            return PANEL_BOX_KEYS.flatMap(key => {
              const value = expected[key];
              return value !== undefined && Math.abs(box[key] - value) > Chatbot.GEOMETRY_TOLERANCE_PX
                ? [`${key} is ${box[key]}, expected ${value}`]
                : [];
            });
          },
          { message: `The assistant panel's box should match (±${Chatbot.GEOMETRY_TOLERANCE_PX}px)` },
        )
        .toEqual([]);
    });
  }

  /** Hovers `handle` (which waits for it to stop moving), then drags from its middle by `dx` and `dy`. */
  private async dragBy(handle: Locator, dx: number, dy: number): Promise<void> {
    await handle.hover();
    const box = await handle.boundingBox();
    if (!box) {
      throw new Error(`The drag handle ${handle.toString()} has no position: it isn't visible`);
    }
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 5 });
    await this.page.mouse.up();
  }

  /** Checks "Toggle wide view" reports, through `aria-pressed`, whether the panel is in wide view. */
  async verifyWideViewPressed(pressed: boolean): Promise<void> {
    await test.step(`Verify "Toggle wide view" shows as ${pressed ? 'pressed' : 'not pressed'}`, async () => {
      await expect(this.wideViewToggle).toHaveAttribute('aria-pressed', String(pressed));
    });
  }

  /**
   * Checks the panel's header is wholly inside the window and that "Close assistant" and
   * "Toggle wide view" would receive a click there, not an element in front of them such as the
   * site's sticky header. Uses trial clicks, so nothing changes.
   */
  async verifyHeaderControlsReachable(): Promise<void> {
    await test.step("Verify the assistant's header controls can be clicked", async () => {
      await expect(this.header, "The assistant's header should be inside the window").toBeInViewport({ ratio: 1 });
      // A covered button never becomes clickable, so a short timeout fails fast instead of at the
      // test's own timeout.
      await this.closeButton.click({ trial: true, timeout: 5_000 });
      await this.wideViewToggle.click({ trial: true, timeout: 5_000 });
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

  /** Checks the open panel says the assistant isn't switched on and how to switch it on. */
  async verifyNotSwitchedOnNotice(): Promise<void> {
    await test.step('Verify the assistant says it is not switched on', async () => {
      await expect(this.notSwitchedOnNotice).toBeVisible();
      await expect(this.howToSwitchOnNotice).toBeVisible();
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
