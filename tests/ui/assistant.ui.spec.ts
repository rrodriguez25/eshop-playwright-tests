import { claims, expect, knownBug, test } from '../../fixtures/test';
import { findSeededCatalogItem } from '../../helpers/api/catalog';
import { openCatalogInNewTab } from '../../helpers/ui/tabs';
import { Chatbot } from '../../pages/components/chatbot';

// The assistant shows on every page, so each test uses whichever page fits it. eShop runs with no
// AI provider configured, so the panel shows its missing-configuration notice.
// Opening and closing work the same on every page, and don't depend on the notice; these use the catalog.
test.describe('Assistant opening and closing', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.waitUntilLoaded();
  });

  test('Assistant - Starts closed in a new tab', claims('AST-UI-STARTS-CLOSED', 'ui'), async ({ homePage, context }) => {
    await homePage.chatbot.verifyClosed();
    await homePage.chatbot.open();

    const newTab = await openCatalogInNewTab(context);
    await newTab.chatbot.waitUntilLoaded();

    // The open state is kept per tab, so opening it in the first tab leaves the new one closed.
    await newTab.chatbot.verifyClosed();
    await homePage.chatbot.verifyOpen();
  });

  test('Assistant - Ask the assistant button controls the Shopping assistant panel', claims('AST-UI-BUTTON-CONTROLS-PANEL', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.verifyToggleControlsPanel();
  });

  test('Assistant - Ask the assistant opens the panel', claims('AST-UI-OPEN', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.toggleButton.click();

    await homePage.chatbot.verifyOpen();
  });

  test('Assistant - Opening puts the cursor in the message box', claims('AST-UI-OPEN-FOCUS', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.toggleButton.click();

    await expect(homePage.chatbot.messageBox).toBeFocused();
  });

  test('Assistant - Close assistant hides the panel', claims('AST-UI-CLOSE', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.open();

    await homePage.chatbot.closeButton.click();

    await homePage.chatbot.verifyClosed();
  });

  test('Assistant - Closing returns focus to the Ask the assistant button', claims('AST-UI-CLOSE-FOCUS', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.open();

    await homePage.chatbot.closeButton.click();

    await expect(homePage.chatbot.toggleButton).toBeFocused();
  });

  test('Assistant - Ask the assistant closes an open panel', claims('AST-UI-TOGGLE-CLOSES', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.open();

    await homePage.chatbot.toggleButton.click();

    await homePage.chatbot.verifyClosed();
  });
});

// The layout every page uses renders the button, so one page per kind of visitor stands for the rest.
test.describe('Assistant button for an anonymous visitor', { tag: '@assistant-bot' }, () => {
  test('Assistant - Ask the assistant shows on an item page to an anonymous visitor', claims('AST-UI-BUTTON-EVERY-PAGE', 'ui'), async ({ itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.chatbot.toggleButton).toBeVisible();
  });
});

test.describe('Assistant for a logged-in user', { tag: '@assistant-bot' }, () => {
  // Viewing the cart and the assistant changes nothing alice owns, so the shared static user is safe.
  test.use({ user: 'alice' });

  test('Assistant - Ask the assistant shows on the cart page to a logged-in user', claims('AST-UI-BUTTON-EVERY-PAGE', 'ui'), async ({ cartPage }) => {
    await cartPage.goto();
    await cartPage.verifyPageIsOpen();

    await expect(cartPage.chatbot.toggleButton).toBeVisible();
  });

  test('Assistant - Shows it is not switched on to a logged-in user', claims('AST-UI-NOTICE-NO-AI', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.chatbot.open();

    await homePage.chatbot.verifyNotSwitchedOnNotice();
  });
});

// eShop runs with no AI provider configured; these tests check what the assistant does then.
test.describe('Assistant with no AI provider', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();
  });

  test('Assistant - Shows it is not switched on to an anonymous visitor', claims('AST-UI-NOTICE-NO-AI', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.verifyNotSwitchedOnNotice();
  });

  test('Assistant - Send message is disabled', claims('AST-UI-SEND-DISABLED-NO-AI', 'ui'), async ({ homePage }) => {
    await expect(homePage.chatbot.sendButton).toBeDisabled();
  });

  test('Assistant - Enter clears the message and adds nothing to the conversation', claims('AST-UI-ENTER-IGNORED-NO-AI', 'ui'), async ({ homePage }) => {
    const message = 'Do you have waterproof hiking boots in size 42?';
    await homePage.chatbot.messageBox.fill(message);

    await homePage.chatbot.messageBox.press('Enter');

    // eShop empties the box in the same render that would add the message, so once it is empty
    // the conversation is final and can be checked at once.
    await expect(homePage.chatbot.messageBox, 'eShop should clear the message box after Enter').toHaveValue('');
    await expect(homePage.chatbot.panel.getByText(message), 'The message should not join the conversation').toHaveCount(0);
    await homePage.chatbot.verifyNotSwitchedOnNotice();
  });
});

test.describe('Assistant while moving between pages', { tag: '@assistant-bot' }, () => {
  test('Assistant - Stays open when a new page loads in the same tab', claims('AST-UI-OPEN-ACROSS-PAGES', 'ui'), async ({ homePage, itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);
    await homePage.goto();
    await homePage.chatbot.open();

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.chatbot.verifyOpen();
  });

  test('Assistant - Stays open after following a catalog filter link', claims('AST-UI-OPEN-ACROSS-PAGES', 'ui'), async ({ homePage, catalogApi }) => {
    const [type] = await catalogApi.getTypes();
    if (!type) {
      throw new Error('The catalog has no product types to filter by');
    }
    await homePage.goto();
    await homePage.chatbot.open();

    // Blazor follows the filter link with enhanced navigation, which morphs the page back to the
    // server's markup (assistant closed); "Clear all filters" shows once that has happened.
    await homePage.typeFilter(type.type).click();
    await expect(homePage.filtersClearAllLink).toBeVisible();

    await homePage.chatbot.verifyOpen();
  });
});

// The suite's 1920x1080 window is wide enough for the full wide view (Chatbot.PANEL_WIDTHS).
test.describe('Assistant wide view', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();
  });

  test('Assistant - Toggle wide view widens the panel and shows as pressed', claims('AST-UI-WIDE-TOGGLE', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.wideViewToggle.click();

    await homePage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);
    await homePage.chatbot.verifyWideViewPressed(true);
  });

  test('Assistant - Toggle wide view again returns the panel to its normal width', claims('AST-UI-WIDE-TOGGLE', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.widen();

    await homePage.chatbot.wideViewToggle.click();

    await homePage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.normal);
    await homePage.chatbot.verifyWideViewPressed(false);
  });

  test('Assistant - Stays wide after the page reloads', claims('AST-UI-WIDE-REMEMBERED', 'ui'), async ({ homePage, page }) => {
    await homePage.chatbot.widen();

    await page.reload();
    await homePage.verifyPageIsOpen();

    await homePage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);
    // Bug: after a reload the wide panel's "Toggle wide view" reports not pressed.
    await knownBug('issue-2026-12-11-42571', async () => {
      await homePage.chatbot.verifyWideViewPressed(true);
    });
  });

  test('Assistant - Stays wide on another page', claims('AST-UI-WIDE-REMEMBERED', 'ui'), async ({ homePage, itemPage, catalogApi }) => {
    const item = await findSeededCatalogItem(catalogApi);
    await homePage.chatbot.widen();

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await itemPage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);
    // Bug: after a full page load the wide panel's "Toggle wide view" reports not pressed.
    await knownBug('issue-2026-12-11-42571', async () => {
      await itemPage.chatbot.verifyWideViewPressed(true);
    });
  });

  test('Assistant - Stays wide after following a catalog filter link', claims('AST-UI-WIDE-REMEMBERED', 'ui'), async ({ homePage, catalogApi }) => {
    const [type] = await catalogApi.getTypes();
    if (!type) {
      throw new Error('The catalog has no product types to filter by');
    }
    await homePage.chatbot.widen();

    // Blazor follows the filter link with enhanced navigation, which morphs the dock back to the
    // server's markup (normal width); "Clear all filters" shows once that has happened.
    await homePage.typeFilter(type.type).click();
    await expect(homePage.filtersClearAllLink).toBeVisible();

    await homePage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);
    await homePage.chatbot.verifyWideViewPressed(true);
  });
});

// A common laptop window: the wide view's preset height and bottom offset (ShowChatbotButton.razor.css)
// leave less room above it than in the suite's 1080px-tall window.
test.describe('Assistant wide view in a 720px-tall window', { tag: '@assistant-bot' }, () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('Assistant - Wide view keeps its header controls inside a 720px-tall window and clickable', claims('AST-UI-WIDE-FITS-WINDOW', 'ui'), async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();

    await homePage.chatbot.wideViewToggle.click();
    // Wait for the panel to finish widening, so the header is checked where the wide view puts it.
    await homePage.chatbot.verifyPanelWidth(Chatbot.PANEL_WIDTHS.wide);

    // Bug: the wide panel's header leaves the top of the window, under the site's header.
    await knownBug('issue-2026-12-11-70626', async () => {
      await homePage.chatbot.verifyHeaderControlsReachable();
    });
  });
});

// 768px is the widest window eShop lays the assistant out as a sheet in (Chatbot.razor.css).
test.describe('Assistant in a 768px-wide window', { tag: '@assistant-bot' }, () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('Assistant - Offers no wide view in a 768px-wide window', claims('AST-UI-WIDE-NOT-ON-NARROW', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.chatbot.open();

    await expect(homePage.chatbot.wideViewToggle).toBeHidden();
  });
});

test.describe('Assistant in a 769px-wide window', { tag: '@assistant-bot' }, () => {
  test.use({ viewport: { width: 769, height: 1024 } });

  test('Assistant - Offers wide view in a window just wider than 768px', claims('AST-UI-WIDE-NOT-ON-NARROW', 'ui'), async ({ homePage }) => {
    await homePage.goto();

    await homePage.chatbot.open();

    await expect(homePage.chatbot.wideViewToggle).toBeVisible();
  });
});

// Dragging works in the suite's 1920x1080 window, wider than the 768px where eShop turns it off.
// The panel opens anchored to the bottom-right corner, so these distances keep it in the window.
test.describe('Assistant dragging', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();
  });

  test('Assistant - Dragging the header moves the panel by the same distance', claims('AST-UI-DRAG-STAYS-IN-WINDOW', 'ui'), async ({ homePage }) => {
    const before = await homePage.chatbot.readPanelBox();

    await homePage.chatbot.dragHeaderBy(-300, -200);

    await homePage.chatbot.verifyPanelBox({ x: before.x - 300, y: before.y - 200, width: before.width, height: before.height });
  });

  test('Assistant - Dragging past the top-left corner stops the panel 8px inside the window', claims('AST-UI-DRAG-STAYS-IN-WINDOW', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.dragHeaderBy(-3000, -3000);

    await homePage.chatbot.verifyPanelBox({ x: Chatbot.WINDOW_GAP_PX, y: Chatbot.WINDOW_GAP_PX });
  });

  test('Assistant - Dragging past the bottom-right corner stops the panel 8px inside the window', claims('AST-UI-DRAG-STAYS-IN-WINDOW', 'ui'), async ({ homePage, page }) => {
    const viewport = page.viewportSize();
    if (!viewport) {
      throw new Error('The browser window has no fixed size to drag the assistant against');
    }
    const before = await homePage.chatbot.readPanelBox();

    await homePage.chatbot.dragHeaderBy(3000, 3000);

    // eShop keeps the dock 8px from the window's edges; the panel's border overhangs the dock's
    // right and bottom by 2px.
    await homePage.chatbot.verifyPanelBox({
      x: viewport.width - Chatbot.WINDOW_GAP_PX - (before.width - Chatbot.BORDER_BOX_PX),
      y: viewport.height - Chatbot.WINDOW_GAP_PX - (before.height - Chatbot.BORDER_BOX_PX),
    });
  });
});

// The panel opens anchored to the bottom-right corner, so these tests grow it up and to the left,
// where the suite's 1920x1080 window has room.
test.describe('Assistant resizing', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();
  });

  test('Assistant - Dragging the top-left corner grip enlarges the panel and keeps its bottom-right corner in place', claims('AST-UI-RESIZE-MINIMUM', 'ui'), async ({ homePage }) => {
    const before = await homePage.chatbot.readPanelBox();

    await homePage.chatbot.resizeBy('nw', -120, -100);

    await homePage.chatbot.verifyPanelBox({ x: before.x - 120, y: before.y - 100, width: before.width + 120, height: before.height + 100 });
  });

  test('Assistant - Dragging the left edge grip widens the panel and keeps its height', claims('AST-UI-RESIZE-MINIMUM', 'ui'), async ({ homePage }) => {
    const before = await homePage.chatbot.readPanelBox();

    await homePage.chatbot.resizeBy('w', -150, 0);

    await homePage.chatbot.verifyPanelBox({ x: before.x - 150, y: before.y, width: before.width + 150, height: before.height });
  });

  test('Assistant - Resizing stops at the minimum width of 320 pixels', claims('AST-UI-RESIZE-MINIMUM', 'ui'), async ({ homePage }) => {
    const before = await homePage.chatbot.readPanelBox();

    await homePage.chatbot.resizeBy('w', 300, 0);

    // The right edge stays where it was, so the panel stops 320px wide plus its border.
    await homePage.chatbot.verifyPanelBox({ x: before.x + before.width - Chatbot.PANEL_MIN_SIZE.width, width: Chatbot.PANEL_MIN_SIZE.width });
  });

  test('Assistant - Resizing stops at the minimum height, no shorter than 380 pixels', claims('AST-UI-RESIZE-MINIMUM', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.resizeBy('n', 0, 400);

    // The dock's own CSS minimum (384px) is taller than chat-dock.js's 380, so that is where it stops.
    await homePage.chatbot.verifyPanelBox({ height: Chatbot.PANEL_MIN_SIZE.height });
  });
});

test.describe('Assistant position and size after a reload', { tag: '@assistant-bot' }, () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
    await homePage.chatbot.open();
  });

  // The expected box is worked out from where the panel opened, not read after the drag, so a
  // drag that did nothing can't pass as remembered.
  test('Assistant - Opens where it was dragged to after the page reloads', claims('AST-UI-GEOMETRY-REMEMBERED', 'ui'), async ({ homePage, page }) => {
    const before = await homePage.chatbot.readPanelBox();
    await homePage.chatbot.dragHeaderBy(-300, -200);

    await page.reload();
    await homePage.verifyPageIsOpen();

    await homePage.chatbot.verifyPanelBox({ x: before.x - 300, y: before.y - 200, width: before.width, height: before.height });
  });

  test('Assistant - Opens at the size it was resized to after the page reloads', claims('AST-UI-GEOMETRY-REMEMBERED', 'ui'), async ({ homePage, page }) => {
    const before = await homePage.chatbot.readPanelBox();
    await homePage.chatbot.resizeBy('nw', -120, -100);

    await page.reload();
    await homePage.verifyPageIsOpen();

    await homePage.chatbot.verifyPanelBox({ x: before.x - 120, y: before.y - 100, width: before.width + 120, height: before.height + 100 });
  });
});

test.describe('Links that ask for the assistant', { tag: '@assistant-bot' }, () => {
  test('Assistant - A link asking for the assistant opens the page with it open', claims('AST-ROUTE-LINK-OPENS', 'ui'), async ({ homePage }) => {
    await homePage.gotoWithQuery(Chatbot.DEEP_LINK_QUERY);
    await homePage.verifyPageIsOpen();

    await homePage.chatbot.verifyOpen();
  });

  test('Assistant - A link asking for the assistant leaves the address without the request but with its filter', claims('AST-ROUTE-LINK-CLEANED', 'ui'), async ({ homePage, catalogApi, page }) => {
    const [type] = await catalogApi.getTypes();
    if (type?.id === undefined) {
      throw new Error('The catalog has no product type with an id to filter by');
    }
    const typeId = String(type.id);

    await homePage.gotoWithQuery({ type: typeId, ...Chatbot.DEEP_LINK_QUERY });

    await expect(page, 'The address should keep the type filter and drop the assistant request').toHaveURL(url => {
      const query = url.searchParams;
      return query.get('type') === typeId && !Object.keys(Chatbot.DEEP_LINK_QUERY).some(key => query.has(key));
    });
  });
});
