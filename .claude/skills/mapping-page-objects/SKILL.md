---
name: mapping-page-objects
description: Use when a test needs a page, component, locator or state that pages/ doesn't have yet, when eShop's markup or text changed under a page object, when confirming locators marked `// Unverified:`, or when asked to sweep a whole eShop screen into a page object.
---

# Mapping page objects

## Overview

Page objects grow with the tests: map what the current test needs on a screen, and nothing else.
The test that needed a locator is what verifies it. A whole-screen inventory is a separate sweep,
done only when asked (see the end).

Each element is mapped from two sources: eShop's `.razor` source says **what exists** and when it
renders; the live page says **how to locate it**. A single snapshot shows one state, so the source
is what tells you which other states a locator must not match.

The rules for the result are in `docs/playwright-conventions.md` (§3 Locators, §5 Page objects
and Components) and the background in `docs/ai-workflow.md` ("Mapping a page object from both").
This skill is the procedure; it doesn't repeat those rules.

Use absolute paths in shell commands: the eShop clone (`C:\GitHub\eShop`) and this repo are both
open, and a `cd` moves the working directory between them.

## Procedure

1. **List what the test needs on this screen:** the elements it acts on or asserts, the page's
   `readyIndicator` if the page is new, and, for a stream-rendered page
   (`@attribute [StreamRendering]`), the locator that marks the loaded state the test waits for.
   That list is the whole job; elements next to them stay unmapped.

2. **Read the source for those elements.** Start from the route's `.razor` file and follow what
   it pulls in ([eshop-sources.md](eshop-sources.md) says where each kind of file lives). For each
   element note the condition it renders under and its text, taken from source and the live page,
   never from docs or memory. Read the other branches around it only to pick a locator that can't
   match them (the empty state's link vs. a row's link).

3. **Decide the classes.** For each part, ask which other screens show it.
   - Two or more screens, or a self-contained widget (dialog, drawer): a component in
     `pages/components/`. Check whether it's already mapped there; the header is (`HeaderBar`).
   - Only this screen: its locators go in the page object, however separate the part looks.
   - Route parameters: a template and types on `BasePage<{ ... }>`.

4. **Locate each element live,** in the state where it renders.
   - **Read-only states** can be explored with Playwright MCP; read each snapshot against
     [snapshot-traps.md](snapshot-traps.md). Reach states by URL when you can. Snapshots are saved
     under `test-results/playwright-mcp/`; grep the region you need.
   - **Login-gated pages** in MCP: log in as a static user (conventions §8): the username from
     `data/users.json`, the password `USER_PASSWORD` typed into Identity's form. Never write the
     password into any file.
   - **States that change a user's basket, orders or profile** (a filled bag, a placed order) are
     never reached in the MCP browser with a static user. Reach them in the test itself, logged
     in as `user: 'new'`, and print what you need while writing the locator
     (`console.log(await page.getByRole('main').ariaSnapshot())`); remove the print afterwards.
   - When a state the source says should render can't be reached, find out what the server
     returns (`curl -sk -w "%{http_code}"`). A mismatch may be an eShop bug: report it, don't
     work around it.

5. **Write only those elements** into the page object, following the conventions. For a
   stream-rendered page, say in the class comment which locator marks each loaded state you
   mapped. An element mapped but not yet run by any test (its test is blocked) gets
   `// Unverified:` with the source file and condition; otherwise none.

6. **Verify by running the test that needed it.** A locator is verified when a passing test uses
   it in the state where it renders, not when a snapshot looked right. When the test can't run yet,
   a throwaway `tests/ui/zz-locator-probe.spec.ts` stands in: it puts each locator in its state
   and asserts on it, and is deleted before committing. Remove any `// Unverified:` marker a test
   now confirms, on the same page.

7. **Clean up the MCP browser** if you used it: log out, and remove `localStorage` keys you set
   (the catalog sort is `aw.catalog.sort.v1`).

8. **Register a new page** as a fixture with `pageFixture()` (components have none). The test that
   needed it is its check that the page opens.

9. **Report** what was mapped and for which test, anything left `// Unverified:` and why, suspected
   eShop bugs, and any convention gap, with a proposed rule. Suspected bugs go in the report
   only; never run `pnpm bugs:add` or edit `data/bugs.json`. The test writer logs a bug once a
   correct test fails.

## Sweeping a whole screen

Only when asked to map a full screen (a page sweep), step 1 becomes an inventory of every element
a test could act on or assert, from the source before the browser:

| Element | Renders when | Source file |
| --- | --- | --- |
| "Add to shopping bag" button | logged in | `Pages/Item/ItemPage.razor` |

Include every `@if` / `else` and `<AuthorizeView>` branch, empty, error and loading states,
query-parameter states, and states only a script creates (open listbox, dialog, hover menu). Leave
out decorative and script-internal elements and list them in the report. Every inventory element
is mapped; those not run in a probe get `// Unverified:`.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Mapping the whole page because it was open anyway | Map what the test touches; a sweep only when asked (step 1) |
| A locator that also matches another state of the page | Read the branches around it in source, pick one that can't (step 2) |
| Copying button text from a doc or example | Text from source and the live page only (step 2) |
| A new class for a part only one screen shows | Keep it in the page object (step 3) |
| Changing a static user's basket to see a state | Reach it in the test as `user: 'new'` (step 4) |
| Calling a locator verified because the snapshot looked right | Run the test that uses it (step 6) |
| A component method returning a page object | Circular import through `BasePage`; put the action in the page or `helpers/ui/` |
| Logging a suspected eShop bug with `pnpm bugs:add` | List it in the report (step 9) |
