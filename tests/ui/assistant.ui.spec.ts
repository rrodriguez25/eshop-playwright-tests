import { claims, expect, test } from '../../fixtures/test';
import { openCatalogInNewTab } from '../../helpers/ui/tabs';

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

  test(
    'Assistant - Ask the assistant button controls the Shopping assistant panel',
    claims('AST-UI-BUTTON-CONTROLS-PANEL', 'ui'),
    async ({ homePage }) => {
      await homePage.chatbot.verifyToggleControlsPanel();
    },
  );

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

  test(
    'Assistant - Closing returns focus to the Ask the assistant button',
    claims('AST-UI-CLOSE-FOCUS', 'ui'),
    async ({ homePage }) => {
      await homePage.chatbot.open();

      await homePage.chatbot.closeButton.click();

      await expect(homePage.chatbot.toggleButton).toBeFocused();
    },
  );

  test('Assistant - Ask the assistant closes an open panel', claims('AST-UI-TOGGLE-CLOSES', 'ui'), async ({ homePage }) => {
    await homePage.chatbot.open();

    await homePage.chatbot.toggleButton.click();

    await homePage.chatbot.verifyClosed();
  });
});
