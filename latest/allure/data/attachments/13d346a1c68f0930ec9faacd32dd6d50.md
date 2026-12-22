# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/login.ui.spec.ts >> Identity login form >> Login - Return address on another site without a scheme lands on the home page instead
- Location: tests/ui/login.ui.spec.ts:200:3

# Error details

```
Error: Where the web app sends the user after login

expect(received).not.toBe(expected) // Object.is equality

Expected: not "other-site.invalid"
```

# Test source

```ts
  110 |     await loginPage.verifyErrors([LoginPage.TEXTS.usernameRequired]);
  111 |     await verifyNoOneSignedIn(page);
  112 |   });
  113 | 
  114 |   // The username is a real account's, so only the empty password stops the login. An empty field
  115 |   // never reaches the password check, so it doesn't count toward the account's lockout.
  116 |   test('Login - Empty password is refused as a required field and signs no one in', claims('IDN-VAL-REQUIRED-FIELDS', 'ui'), async ({ page, homePage, testData }) => {
  117 |     const user = await testData.users.create();
  118 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  119 | 
  120 |     await loginPage.logIn({ username: user.username, password: '' });
  121 | 
  122 |     await loginPage.verifyErrors([LoginPage.TEXTS.passwordRequired]);
  123 |     await verifyNoOneSignedIn(page);
  124 |   });
  125 | 
  126 |   // An unknown username never counts toward a real account's lockout.
  127 |   test('Login - Unknown username is refused with Invalid username or password', claims('IDN-AUTH-UNKNOWN-USER', 'ui'), async ({ page, homePage }) => {
  128 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  129 | 
  130 |     await loginPage.logIn({ username: uniqueName('unknown-user'), password: 'Not-the-password1$' });
  131 | 
  132 |     await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  133 |   });
  134 | 
  135 |   // A user of its own: wrong passwords count toward Identity's lockout.
  136 |   test('Login - Wrong password for an existing account is refused with Invalid username or password', claims('IDN-AUTH-WRONG-PASSWORD', 'ui'), async ({ page, homePage, testData }) => {
  137 |     const user = await testData.users.create();
  138 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  139 | 
  140 |     await loginPage.logIn({ username: user.username, password: `${user.password}-wrong` });
  141 | 
  142 |     await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  143 |   });
  144 | 
  145 |   test('Login - Right username and password take the user back to the web app logged in as them', claims('IDN-AUTH-LOGIN-SUCCESS', 'ui'), async ({ page, homePage, testData }) => {
  146 |     const user = await testData.users.create();
  147 |     await homePage.goto();
  148 |     const loginPage = await signIn(page);
  149 | 
  150 |     await loginPage.logIn(user);
  151 | 
  152 |     await homePage.verifyPageIsOpen();
  153 |     await homePage.header.verifyLoggedInAs(user.username);
  154 |   });
  155 | 
  156 |   // A user of its own: the account is locked for 5 minutes. The wrong passwords go over HTTP; only
  157 |   // the login with the right one is typed.
  158 |   test('Login - Locked account is refused with Invalid username or password even with the right password', claims('IDN-AUTH-LOCKOUT', 'ui'), async ({ page, homePage, identity, testData }) => {
  159 |     const user = await testData.users.create();
  160 |     await enterWrongPasswords(identity, user, LOCKOUT_LIMIT);
  161 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  162 | 
  163 |     await loginPage.logIn(user);
  164 | 
  165 |     await loginPage.verifyErrors([LoginPage.TEXTS.invalidCredentials]);
  166 |   });
  167 | 
  168 |   test('Login - Refused login shows the typed username again with the password box empty', claims('IDN-VAL-KEEPS-USERNAME', 'ui'), async ({ page, homePage }) => {
  169 |     const username = uniqueName('unknown-user');
  170 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  171 | 
  172 |     await loginPage.logIn({ username, password: 'Not-the-password1$' });
  173 | 
  174 |     // The error only appears once Identity has answered, so the boxes below are its answer, not what was typed.
  175 |     await expect(loginPage.errorMessages).toHaveText([LoginPage.TEXTS.invalidCredentials]);
  176 |     await expect(loginPage.passwordInput, 'Password box after a refused login').toHaveValue('');
  177 |     await expect(loginPage.usernameInput, 'Username box after a refused login').toHaveValue(username);
  178 |   });
  179 | 
  180 |   test('Login - Signing in from an item page lands back on that item page', claims('IDN-ROUTE-RETURN-TO-PAGE', 'ui'), async ({ page, itemPage, testData }) => {
  181 |     const user = await testData.users.create();
  182 |     await itemPage.goto({ itemId: SEEDED_ITEM_ID });
  183 |     const loginPage = await signIn(page);
  184 | 
  185 |     await loginPage.logIn(user);
  186 | 
  187 |     await itemPage.verifyPageIsOpen({ itemId: SEEDED_ITEM_ID });
  188 |     await itemPage.header.verifyLoggedInAs(user.username);
  189 |   });
  190 | 
  191 |   test('Login - Return address on another site lands on the home page instead', claims('IDN-ROUTE-RETURN-EXTERNAL-HOME', 'ui'), async ({ page, homePage, testData }) => {
  192 |     const user = await testData.users.create();
  193 |     const loginPage = await openLoginForm(page, OTHER_SITE_PAGE);
  194 | 
  195 |     await loginPage.logIn(user);
  196 | 
  197 |     await homePage.verifyPageIsOpen();
  198 |   });
  199 | 
  200 |   test('Login - Return address on another site without a scheme lands on the home page instead', claims('IDN-ROUTE-RETURN-SCHEMELESS-HOME', 'ui'), async ({ page, homePage, testData }) => {
  201 |     const user = await testData.users.create();
  202 |     const loginPage = await openLoginForm(page, OTHER_SITE_PAGE_SCHEMELESS);
  203 | 
  204 |     // Together, so the redirect is awaited whichever fails first. Outside the wrapper: a refused
  205 |     // login never reaches the web app's redirect, and fails here.
  206 |     const [target] = await Promise.all([waitForLoginAddressRedirect(page), loginPage.logIn(user)]);
  207 | 
  208 |     // Bug: the web app redirects to '//host/page' after login, leaving eShop.
  209 |     await knownBug('issue-2026-12-16-23513', async () => {
> 210 |       expect(target.host, 'Where the web app sends the user after login').not.toBe(new URL(OTHER_SITE_PAGE).host);
      |                                                                               ^ Error: Where the web app sends the user after login
  211 |       await homePage.verifyPageIsOpen();
  212 |     });
  213 |   });
  214 | });
  215 | 
  216 | test.describe('Opening the login address as alice', { tag: '@identity' }, () => {
  217 |   test.use({ user: 'alice' });
  218 | 
  219 |   test('Login - Logged-in user opening the login address goes straight to the page it names', claims('IDN-ROUTE-LOGGED-IN-SKIPS-FORM', 'ui'), async ({ page, context, ordersPage }) => {
  220 |     // Without Identity's sign-in, a login that went through Identity would stop at its form, so
  221 |     // landing on the page proves the web app let its own logged-in user through.
  222 |     await dropIdentitySignIn(context);
  223 | 
  224 |     await openLoginAddress(page, ordersPage.URL_PATH);
  225 | 
  226 |     await ordersPage.verifyPageIsOpen();
  227 |   });
  228 | 
  229 |   test('Login - Signing in again while still signed in to Identity skips the login form', claims('IDN-AUTH-SSO-SKIPS-FORM', 'ui'), async ({ context, homePage }) => {
  230 |     await dropWebAppSession(context);
  231 |     await homePage.goto();
  232 | 
  233 |     await homePage.header.signInLink.click();
  234 | 
  235 |     await homePage.verifyPageIsOpen();
  236 |     await homePage.header.verifyLoggedInAs(staticUser('alice').username);
  237 |   });
  238 | });
  239 | 
  240 | // Each test logs in a user of its own: 'Remember me' and the restart change the user's sign-in.
  241 | test.describe('Remember me', { tag: '@identity' }, () => {
  242 |   // The web app's own login is a session cookie, so after the restart Sign in goes to Identity,
  243 |   // and only a sign-in Identity kept can let the user through without the form.
  244 |   test('Login - Remember me lets the user sign in again after a browser restart without the login form', claims('IDN-AUTH-REMEMBER-ME-RESTART-SKIPS-FORM', 'ui'), async ({ page, context, homePage, testData }) => {
  245 |     const user = await testData.users.create();
  246 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  247 |     await loginPage.rememberMeCheckbox.check();
  248 |     await loginPage.logIn(user);
  249 |     await homePage.verifyPageIsOpen();
  250 |     await restartBrowser(context);
  251 |     await homePage.goto();
  252 | 
  253 |     await homePage.header.signInLink.click();
  254 | 
  255 |     await homePage.verifyPageIsOpen();
  256 |     await homePage.header.verifyLoggedInAs(user.username);
  257 |   });
  258 | 
  259 |   test('Login - Without Remember me signing in after a browser restart asks for the username and password again', claims('IDN-AUTH-NO-REMEMBER-RESTART-ASKS', 'ui'), async ({ page, context, homePage, testData }) => {
  260 |     const user = await testData.users.create();
  261 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  262 |     await loginPage.logIn(user);
  263 |     await homePage.verifyPageIsOpen();
  264 |     await restartBrowser(context);
  265 |     await homePage.goto();
  266 | 
  267 |     await homePage.header.signInLink.click();
  268 | 
  269 |     await loginPage.verifyPageIsOpen();
  270 |   });
  271 | 
  272 |   // ASP.NET Core's cookie handler writes a persistent cookie's Expires from the sign-in ticket's
  273 |   // ExpiresUtc, so the cookie's expiry is the sign-in's lifetime; only that Expires is checked, as
  274 |   // waiting the 14 days out to see the sign-in end isn't possible.
  275 |   test('Login - Remember me keeps the user signed in to Identity for 14 days', claims('IDN-AUTH-REMEMBER-ME-LIFETIME', 'ui'), async ({ page, context, homePage, testData }) => {
  276 |     const user = await testData.users.create();
  277 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  278 |     await loginPage.rememberMeCheckbox.check();
  279 |     const loginStarted = Date.now();
  280 | 
  281 |     await loginPage.logIn(user);
  282 | 
  283 |     await homePage.verifyPageIsOpen();
  284 |     const loginEnded = Date.now();
  285 |     const expiry = await identitySignInExpiry(context);
  286 |     const expiresAt = expiry === 'session' ? Number.NaN : expiry.getTime();
  287 |     expect(expiresAt, "Expiry of Identity's sign-in cookie, ms since the epoch (NaN: a session cookie)").toBeGreaterThanOrEqual(loginStarted + REMEMBER_ME_LIFETIME_MS - COOKIE_EXPIRY_SLACK_MS);
  288 |     expect(expiresAt, "Expiry of Identity's sign-in cookie, ms since the epoch (NaN: a session cookie)").toBeLessThanOrEqual(loginEnded + REMEMBER_ME_LIFETIME_MS + COOKIE_EXPIRY_SLACK_MS);
  289 |   });
  290 | });
  291 | 
  292 | test.describe('Header without a user', { tag: '@identity' }, () => {
  293 |   test('Login - Header shows Sign in when no one is logged in', claims('IDN-UI-HEADER-SIGN-IN', 'ui'), async ({ homePage }) => {
  294 |     await homePage.goto();
  295 | 
  296 |     await homePage.verifyPageIsOpen();
  297 |     await expect(homePage.header.signInLink).toBeVisible();
  298 |   });
  299 | });
  300 | 
```