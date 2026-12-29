# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/assistant.ui.spec.ts >> Assistant wide view >> Assistant - Stays wide after the page reloads
- Location: tests/ui/assistant.ui.spec.ts:181:3

# Error details

```
Error: expect(locator).toHaveAttribute(expected) failed

Locator:  getByRole('dialog', { name: 'Shopping assistant', includeHidden: true }).getByRole('button', { name: 'Toggle wide view' })
Expected: "true"
Received: "false"
Timeout:  5000ms

Call log:
  - Expect "toHaveAttribute" getByRole('dialog', { name: 'Shopping assistant', includeHidden: true }).getByRole('button', { name: 'Toggle wide view' }) with timeout 5000ms
  - waiting for getByRole('dialog', { name: 'Shopping assistant', includeHidden: true }).getByRole('button', { name: 'Toggle wide view' })
    14 × locator resolved to <button type="button" b-g9e44yhfpp="" data-chat-size="" class="chatbot-size" aria-pressed="false" title="Toggle wide view" aria-label="Toggle wide view">…</button>
       - unexpected value "false"

```

```yaml
- button "Toggle wide view"
```

# Test source

```ts
  156 |   }
  157 | 
  158 |   /**
  159 |    * The open panel's position and size in the window, once it has stopped moving: opening it
  160 |    * animates, so the box is read until two reads in a row agree.
  161 |    */
  162 |   async readPanelBox(): Promise<PanelBox> {
  163 |     return test.step("Read the assistant's position and size", async () => {
  164 |       // Every read is kept, so the box returned has the type TypeScript sees: a variable assigned
  165 |       // inside the poll's callback would still read as null to it after the poll.
  166 |       const reads: (PanelBox | null)[] = [];
  167 |       await expect
  168 |         .poll(
  169 |           async () => {
  170 |             reads.push(await this.panel.boundingBox());
  171 |             const [previous, current] = reads.slice(-2);
  172 |             return current !== null && current !== undefined && JSON.stringify(current) === JSON.stringify(previous);
  173 |           },
  174 |           { message: 'The assistant panel should be visible and stop moving' },
  175 |         )
  176 |         .toBe(true);
  177 |       const current = reads.at(-1);
  178 |       if (!current) {
  179 |         throw new Error(`The "${Chatbot.TEXTS.panel}" panel has no position: it isn't visible`);
  180 |       }
  181 |       return current;
  182 |     });
  183 |   }
  184 | 
  185 |   /**
  186 |    * Drags the open panel by its header: presses the mouse in the header's middle, moves it by
  187 |    * `dx` and `dy` (which may end outside the window) and lets go.
  188 |    */
  189 |   async dragHeaderBy(dx: number, dy: number): Promise<void> {
  190 |     await test.step(`Drag the assistant by its header ${dx}px across and ${dy}px down`, async () => {
  191 |       await this.dragBy(this.header, dx, dy);
  192 |     });
  193 |   }
  194 | 
  195 |   /** Resizes the open panel by dragging the grip on one of its edges or corners by `dx` and `dy`. */
  196 |   async resizeBy(grip: ResizeGrip, dx: number, dy: number): Promise<void> {
  197 |     await test.step(`Resize the assistant from its ${grip} grip ${dx}px across and ${dy}px down`, async () => {
  198 |       await this.dragBy(this.resizeGrip(grip), dx, dy);
  199 |     });
  200 |   }
  201 | 
  202 |   /**
  203 |    * The resize grip on one edge (`n`, `e`, `s`, `w`) or corner (`nw`, `ne`, `sw`, `se`) of the
  204 |    * panel. Shown in windows wider than 768px.
  205 |    */
  206 |   resizeGrip(grip: ResizeGrip): Locator {
  207 |     // CSS: the grips are empty aria-hidden strips with no role, name or text; chat-dock.js finds
  208 |     // them by this attribute too. Source: eShop `Chatbot.razor` (`data-chat-resize`).
  209 |     return this.panel.locator(`[data-chat-resize="${grip}"]`);
  210 |   }
  211 | 
  212 |   /**
  213 |    * Checks the open panel's box matches `expected` within `GEOMETRY_TOLERANCE_PX` on each value
  214 |    * given. Polls, because opening the panel animates.
  215 |    */
  216 |   async verifyPanelBox(expected: Partial<PanelBox>): Promise<void> {
  217 |     await test.step(`Verify the assistant's box is ${JSON.stringify(expected)}`, async () => {
  218 |       await expect
  219 |         .poll(
  220 |           async () => {
  221 |             const box = await this.panel.boundingBox();
  222 |             if (!box) {
  223 |               return ['the panel is not visible'];
  224 |             }
  225 |             return PANEL_BOX_KEYS.flatMap(key => {
  226 |               const value = expected[key];
  227 |               return value !== undefined && Math.abs(box[key] - value) > Chatbot.GEOMETRY_TOLERANCE_PX
  228 |                 ? [`${key} is ${box[key]}, expected ${value}`]
  229 |                 : [];
  230 |             });
  231 |           },
  232 |           { message: `The assistant panel's box should match (±${Chatbot.GEOMETRY_TOLERANCE_PX}px)` },
  233 |         )
  234 |         .toEqual([]);
  235 |     });
  236 |   }
  237 | 
  238 |   /** Hovers `handle` (which waits for it to stop moving), then drags from its middle by `dx` and `dy`. */
  239 |   private async dragBy(handle: Locator, dx: number, dy: number): Promise<void> {
  240 |     await handle.hover();
  241 |     const box = await handle.boundingBox();
  242 |     if (!box) {
  243 |       throw new Error(`The drag handle ${handle.toString()} has no position: it isn't visible`);
  244 |     }
  245 |     const x = box.x + box.width / 2;
  246 |     const y = box.y + box.height / 2;
  247 |     await this.page.mouse.move(x, y);
  248 |     await this.page.mouse.down();
  249 |     await this.page.mouse.move(x + dx, y + dy, { steps: 5 });
  250 |     await this.page.mouse.up();
  251 |   }
  252 | 
  253 |   /** Checks "Toggle wide view" reports, through `aria-pressed`, whether the panel is in wide view. */
  254 |   async verifyWideViewPressed(pressed: boolean): Promise<void> {
  255 |     await test.step(`Verify "Toggle wide view" shows as ${pressed ? 'pressed' : 'not pressed'}`, async () => {
> 256 |       await expect(this.wideViewToggle).toHaveAttribute('aria-pressed', String(pressed));
      |                                         ^ Error: expect(locator).toHaveAttribute(expected) failed
  257 |     });
  258 |   }
  259 | 
  260 |   /**
  261 |    * Checks the panel's header is wholly inside the window and that "Close assistant" and
  262 |    * "Toggle wide view" would receive a click there, not an element in front of them such as the
  263 |    * site's sticky header. Uses trial clicks, so nothing changes.
  264 |    */
  265 |   async verifyHeaderControlsReachable(): Promise<void> {
  266 |     await test.step("Verify the assistant's header controls can be clicked", async () => {
  267 |       await expect(this.header, "The assistant's header should be inside the window").toBeInViewport({ ratio: 1 });
  268 |       // A covered button never becomes clickable, so a short timeout fails fast instead of at the
  269 |       // test's own timeout.
  270 |       await this.closeButton.click({ trial: true, timeout: 5_000 });
  271 |       await this.wideViewToggle.click({ trial: true, timeout: 5_000 });
  272 |     });
  273 |   }
  274 | 
  275 |   async verifyOpen(): Promise<void> {
  276 |     await test.step('Verify the assistant is open', async () => {
  277 |       await expect(this.panel).toBeVisible();
  278 |       await expect(this.toggleButton, '"Ask the assistant" should report the panel expanded').toHaveAttribute(
  279 |         'aria-expanded',
  280 |         'true',
  281 |       );
  282 |     });
  283 |   }
  284 | 
  285 |   /** Checks the open panel says the assistant isn't switched on and how to switch it on. */
  286 |   async verifyNotSwitchedOnNotice(): Promise<void> {
  287 |     await test.step('Verify the assistant says it is not switched on', async () => {
  288 |       await expect(this.notSwitchedOnNotice).toBeVisible();
  289 |       await expect(this.howToSwitchOnNotice).toBeVisible();
  290 |     });
  291 |   }
  292 | 
  293 |   /** Checks "Ask the assistant" names the panel's id in `aria-controls`, so assistive tech links the two. */
  294 |   async verifyToggleControlsPanel(): Promise<void> {
  295 |     await test.step('Verify "Ask the assistant" controls the assistant panel', async () => {
  296 |       const panelId = await this.panel.getAttribute('id');
  297 |       if (!panelId) {
  298 |         throw new Error(`The "${Chatbot.TEXTS.panel}" panel has no id for a button to reference`);
  299 |       }
  300 |       await expect(this.toggleButton, `aria-controls should name the panel's id "${panelId}"`).toHaveAttribute(
  301 |         'aria-controls',
  302 |         panelId,
  303 |       );
  304 |     });
  305 |   }
  306 | 
  307 |   /** Checks the panel has rendered but is hidden, and the button reports it collapsed. */
  308 |   async verifyClosed(): Promise<void> {
  309 |     await test.step('Verify the assistant is closed', async () => {
  310 |       await expect(this.panel, 'The assistant panel should be rendered').toBeAttached();
  311 |       await expect(this.panel).toBeHidden();
  312 |       await expect(this.toggleButton, '"Ask the assistant" should report the panel collapsed').toHaveAttribute(
  313 |         'aria-expanded',
  314 |         'false',
  315 |       );
  316 |     });
  317 |   }
  318 | }
  319 | 
```