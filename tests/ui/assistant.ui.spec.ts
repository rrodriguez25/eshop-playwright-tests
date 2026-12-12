import { claims, expect, test } from '../../fixtures/test';
import { openCatalogInNewTab } from '../../helpers/ui/tabs';
import { Chatbot } from '../../pages/components/chatbot';

// The assistant shows on every page; these tests use the catalog. eShop runs with no AI provider
// configured, so the panel shows its missing-configuration notice; opening and closing don't
// depend on that.
test.describe('Assistant opening and closing', () => {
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
test.describe('Assistant button for an anonymous visitor', () => {
  test('Assistant - Ask the assistant shows on an item page to an anonymous visitor', claims('AST-UI-BUTTON-EVERY-PAGE', 'ui'), async ({ itemPage, testData }) => {
    const item = await testData.catalogItems.create();

    await itemPage.goto({ itemId: item.id });
    await itemPage.verifyPageIsOpen({ itemId: item.id });

    await expect(itemPage.chatbot.toggleButton).toBeVisible();
  });
});

test.describe('Assistant for a logged-in user', () => {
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
test.describe('Assistant with no AI provider', () => {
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

test.describe('Assistant while moving between pages', () => {
  test('Assistant - Stays open when a new page loads in the same tab', claims('AST-UI-OPEN-ACROSS-PAGES', 'ui'), async ({ homePage, itemPage, testData }) => {
    const item = await testData.catalogItems.create();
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

test.describe('Links that ask for the assistant', () => {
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
