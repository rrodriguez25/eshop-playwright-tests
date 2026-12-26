# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui/login.ui.spec.ts >> Identity login form >> Login - Login form loads every stylesheet and script it asks for
- Location: tests/ui/login.ui.spec.ts:90:3

# Error details

```
Error: Stylesheets and scripts that failed to load

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 14

- Array []
+ Array [
+   Object {
+     "outcome": 404,
+     "url": "http://localhost:5223/lib/bootstrap/dist/css/bootstrap.min.css",
+   },
+   Object {
+     "outcome": 404,
+     "url": "http://localhost:5223/lib/jquery/dist/jquery.slim.min.js",
+   },
+   Object {
+     "outcome": 404,
+     "url": "http://localhost:5223/lib/bootstrap/dist/js/bootstrap.bundle.min.js",
+   },
+ ]
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - banner [ref=e3]:
    - navigation [ref=e5]:
      - link [ref=e6] [cursor=pointer]:
        - /url: http://localhost:5045
        - img "AdventureWorks" [ref=e7]
  - main [ref=e8]:
    - generic [ref=e9]:
      - complementary [aria-hidden] [ref=e10]:
        - generic [ref=e11]:
          - paragraph [ref=e12]: AdventureWorks
          - paragraph [ref=e13]: Gear up for what's next.
      - region "Login" [ref=e14]:
        - heading "Login" [level=1] [ref=e16]
        - generic [ref=e17]:
          - generic [ref=e18]:
            - generic [ref=e19]: Username
            - textbox "Username" [active] [ref=e20]
          - generic [ref=e21]:
            - generic [ref=e22]: Password
            - textbox "Password" [ref=e23]
          - generic [ref=e25]:
            - checkbox "Remember me" [ref=e26] [cursor=pointer]
            - generic [ref=e27] [cursor=pointer]: Remember me
          - paragraph [ref=e28]: "The default users are alice/bob, password: Pass123$"
          - button "Login" [ref=e29] [cursor=pointer]
  - contentinfo [ref=e30]:
    - paragraph [ref=e33]: © AdventureWorks
```

# Test source

```ts
  1   | import { claims, expect, knownBug, test } from '../../fixtures/test';
  2   | import { enterWrongPasswords } from '../../helpers/api/identity';
  3   | import { staticCredentials, staticUser } from '../../helpers/setup/static-users';
  4   | import { uniqueName } from '../../helpers/setup/unique';
  5   | import { dropIdentitySignIn, dropWebAppSession, identitySignInExpiry, openLoginAddress, openLoginForm, restartBrowser, signIn, verifyNoOneSignedIn, waitForLoginAddressRedirect } from '../../helpers/ui/login';
  6   | import { watchAssetLoads } from '../../helpers/ui/page-assets';
  7   | import { LoginPage } from '../../pages/login-page';
  8   | 
  9   | /** A page on another site, asked for as the return address. `.invalid` never resolves, so no real site is reached. */
  10  | const OTHER_SITE_PAGE = 'https://other-site.invalid/phish';
  11  | /** The same page written without a scheme, which a browser still reads as the other site. */
  12  | const OTHER_SITE_PAGE_SCHEMELESS = '//other-site.invalid/phish';
  13  | /** An item from eShop's catalog seed, only opened, never changed. */
  14  | const SEEDED_ITEM_ID = 1;
  15  | /** Identity locks an account after this many wrong passwords in a row (ASP.NET Identity's default, eShop `src/Identity.API/Program.cs:14`). */
  16  | const LOCKOUT_LIMIT = 5;
  17  | /** How long 'Remember me' keeps a user signed in to Identity: ASP.NET Identity's cookie default, which eShop doesn't change (`src/Identity.API/Program.cs:14`). */
  18  | const REMEMBER_ME_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
  19  | /** A cookie's expiry is written to the second, and the server stamps it while the login is under way. */
  20  | const COOKIE_EXPIRY_SLACK_MS = 5_000;
  21  | 
  22  | test.describe('Logged-in header as alice', { tag: '@identity' }, () => {
  23  |   test.use({ user: 'alice' });
  24  | 
  25  |   test('Login - Account menu shows alice when logged in as alice', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage }) => {
  26  |     await homePage.goto();
  27  | 
  28  |     await homePage.verifyPageIsOpen();
  29  |     await homePage.header.verifyLoggedInAs(staticUser('alice').username);
  30  |   });
  31  | });
  32  | 
  33  | test.describe('Logged-in header as bob', { tag: '@identity' }, () => {
  34  |   test.use({ user: 'bob' });
  35  | 
  36  |   test('Login - Account menu shows bob when logged in as bob', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage }) => {
  37  |     await homePage.goto();
  38  | 
  39  |     await homePage.verifyPageIsOpen();
  40  |     await homePage.header.verifyLoggedInAs(staticUser('bob').username);
  41  |   });
  42  | });
  43  | 
  44  | test.describe('Logged-in header as a new user', { tag: '@identity' }, () => {
  45  |   test.use({ user: 'new' });
  46  | 
  47  |   test('Login - Account menu shows a new user when logged in as them', claims('IDN-UI-HEADER-USER-NAME', 'ui'), async ({ homePage, loggedInUser }) => {
  48  |     await homePage.goto();
  49  | 
  50  |     await homePage.verifyPageIsOpen();
  51  |     await homePage.header.verifyLoggedInAs(loggedInUser.username);
  52  |   });
  53  | });
  54  | 
  55  | test.describe('Switching users', { tag: '@suite' }, () => {
  56  |   test('Login - logInAs switches the browser to a created user, then a static one', async ({ homePage, testData, logInAs }) => {
  57  |     const createdUser = await testData.users.create();
  58  | 
  59  |     await logInAs(createdUser);
  60  |     await homePage.goto();
  61  |     await homePage.header.verifyLoggedInAs(createdUser.username);
  62  | 
  63  |     await logInAs('bob');
  64  |     await homePage.goto();
  65  |     await homePage.header.verifyLoggedInAs(staticUser('bob').username);
  66  |   });
  67  | });
  68  | 
  69  | test.describe('Per-worker login', { tag: '@suite' }, () => {
  70  |   // A worker logs in several users with one client. If the first user's Identity cookie carried
  71  |   // over, the second login would skip Identity's form and fail at its first step.
  72  |   test('Login - One worker logs a second user in after the first', async ({ identity }) => {
  73  |     await identity.logIn(staticCredentials('alice'));
  74  | 
  75  |     await expect(identity.logIn(staticCredentials('bob'))).resolves.toBeDefined();
  76  |   });
  77  | });
  78  | 
  79  | test.describe('Identity login form', { tag: '@identity' }, () => {
  80  |   test('Login - Login form asks for a username and a password, with Remember me and a Login button', claims('IDN-UI-LOGIN-FORM', 'ui'), async ({ page, homePage }) => {
  81  |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  82  | 
  83  |     await expect(loginPage.usernameInput).toBeVisible();
  84  |     await expect(loginPage.passwordInput).toBeVisible();
  85  |     await expect(loginPage.rememberMeCheckbox).toBeVisible();
  86  |     await expect(loginPage.logInButton).toBeVisible();
  87  |   });
  88  | 
  89  |   // The page stays open after it loads, so no later navigation can abort a request it made.
  90  |   test('Login - Login form loads every stylesheet and script it asks for', claims('IDN-UI-LOGIN-ASSETS-LOAD', 'ui'), async ({ page, homePage }) => {
  91  |     const assets = watchAssetLoads(page);
  92  | 
  93  |     await openLoginForm(page, homePage.URL_PATH);
  94  | 
  95  |     const loads = await assets.read();
  96  |     expect(loads, "Stylesheets and scripts the login form asked for on Identity's origin").not.toHaveLength(0);
  97  |     // Bug: Identity's layout asks for bootstrap and jquery files under /lib that answer 404.
  98  |     await knownBug('issue-2026-11-25-33827', async () => {
> 99  |       expect(loads.filter(load => typeof load.outcome !== 'number' || load.outcome >= 400), 'Stylesheets and scripts that failed to load').toEqual([]);
      |                                                                                                                                            ^ Error: Stylesheets and scripts that failed to load
  100 |     });
  101 |   });
  102 | 
  103 |   // The password is a real account's (every user shares it), so only the empty username stops the login.
  104 |   test('Login - Empty username is refused as a required field and signs no one in', claims('IDN-VAL-REQUIRED-FIELDS', 'ui'), async ({ page, homePage, testData }) => {
  105 |     const user = await testData.users.create();
  106 |     const loginPage = await openLoginForm(page, homePage.URL_PATH);
  107 | 
  108 |     await loginPage.logIn({ username: '', password: user.password });
  109 | 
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
```