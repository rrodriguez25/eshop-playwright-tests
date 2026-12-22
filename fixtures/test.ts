import { test as base, expect, type APIRequestContext } from '@playwright/test';
import { CatalogApiService } from '../api/catalog-api-service';
import { IdentityApiService } from '../api/identity-api-service';
import { OrderingApiService } from '../api/ordering-api-service';
import { WebhooksApiService } from '../api/webhooks-api-service';
import { IdentityClient, type Credentials, type SessionState } from '../auth/identity-client';
import { SessionStore } from '../auth/session-store';
import { env } from '../config/env';
import { SESSION_DIR } from '../config/paths';
import { DbClient } from '../db/db-client';
import { TOKEN_CLIENTS } from '../config/token-clients';
import { createCatalogItem, type CreatedCatalogItem } from '../helpers/api/catalog';
import { placeOrder, type PlacedOrder } from '../helpers/api/ordering';
import type { NewCatalogItem } from '../api/catalog-api-service';
import { deleteAllSubscriptions } from '../helpers/api/webhooks';
import { staticCredentials, staticUser, staticUserKeys, type StaticUserKey } from '../helpers/setup/static-users';
import { WebhookPartner } from '../helpers/setup/webhook-partner';
import { cancelSubmittedOrders, createTestUser, deleteTestUser, type Address, type TestUser } from '../helpers/setup/test-users';
import { CartPage } from '../pages/cart-page';
import { CheckoutPage } from '../pages/checkout-page';
import { HomePage } from '../pages/home-page';
import { LoginPage } from '../pages/login-page';
import { OrdersPage } from '../pages/orders-page';
import { ItemPage } from '../pages/item-page';
import { AccessDeniedPage } from '../pages/access-denied-page';
import { LoggedOutPage } from '../pages/logged-out-page';
import { IdentityErrorPage } from '../pages/identity-error-page';
import { GrantsPage } from '../pages/grants-page';
import { apiServiceFixture, pageFixture } from './factory';

/**
 * The web app's login cookie lasts 60 minutes (`SessionCookieLifetimeMinutes` in eShop's
 * `src/WebApp/Extensions/Extensions.cs`). A worker logs a user in again before a saved session
 * gets that old.
 */
const SESSION_MAX_AGE_MS = 50 * 60 * 1000;

/** Usernames of the static users, whose data the suite never deletes. */
const STATIC_USERNAMES = new Set(staticUserKeys.map(key => staticUser(key).username));

/** One page object per screen, built on the test's page. */
type PageFixtures = {
  homePage: HomePage;
  itemPage: ItemPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  loginPage: LoginPage;
  ordersPage: OrdersPage;
  /** Identity's page, on Identity's origin: open it with `openIdentityPage` (helpers/ui/login.ts). */
  loggedOutPage: LoggedOutPage;
  /** Identity's page, on Identity's origin: open it with `openIdentityPage` (helpers/ui/login.ts). */
  accessDeniedPage: AccessDeniedPage;
  /** Identity's page, on Identity's origin: a refused sign-in request (`openSignInRequest`) or `openIdentityPage` opens it (helpers/ui/login.ts). */
  identityErrorPage: IdentityErrorPage;
  /** Identity's page, on Identity's origin: open it with `openIdentityPageAt` (helpers/ui/login.ts) and `identityApi.pageUrl()`. */
  grantsPage: GrantsPage;
};

/** eShop's APIs. */
type ApiFixtures = {
  /**
   * The Ordering API, called as the logged-in user: their token is fetched on first use and sent
   * with every call. `orderingApi.as(user)` calls it as another user (a created one, a static key,
   * or `loggedInUser`); `orderingApi.anonymous()` sends no token.
   */
  orderingApi: OrderingApiService & {
    as(user: Credentials | StaticUserKey): OrderingApiService;
    anonymous(): OrderingApiService;
  };
  /**
   * The Webhooks API, called as the logged-in user the same way as `orderingApi`:
   * `webhooksApi.as(user)` calls it as another user, `webhooksApi.anonymous()` sends no token.
   * After the test, every subscription of a non-static user it called the API as is deleted.
   */
  webhooksApi: WebhooksApiService & {
    as(user: Credentials | StaticUserKey): WebhooksApiService;
    anonymous(): WebhooksApiService;
  };
  /**
   * Identity's own pages over HTTP, for tests of what Identity answers, and the sign-in requests
   * the apps it registers send. Each test gets a request context of its own, with no cookies at
   * the start, that keeps Identity's cookies between calls. `identityApi.newSession()` gives
   * another one, as a second browser or device would be: a second user, or someone not signed in.
   * `identityApi.newSession(session)` starts from a session `identity.logIn()` returned, as the
   * browser of a user who logged in to the web app.
   */
  identityApi: IdentityApiService & { newSession(session?: SessionState): Promise<IdentityApiService> };
  /**
   * A partner of eShop's webhooks, listening on a free port for this test and closed after it: it
   * passes eShop's check of its grant address, unless `webhookPartner.answerGrantChecks()` makes
   * it answer otherwise, and records what eShop sends it.
   * `webhookPartner.subscriptionRequest('OrderPaid', token)` is the request subscribing it.
   */
  webhookPartner: WebhookPartner;
};

type ApiWorkerFixtures = {
  catalogApi: CatalogApiService;
  /** Internal: the Ordering API with no token, which `orderingApi` binds to a user. Specs use `orderingApi`. */
  _orderingApi: OrderingApiService;
  /** Internal: the Webhooks API with no token, which `webhooksApi` binds to a user. Specs use `webhooksApi`. */
  _webhooksApi: WebhooksApiService;
};

/** eShop's databases. */
type DbWorkerFixtures = {
  db: DbClient;
};

/**
 * Who the browser is logged in as. Static users start from a session each worker saves
 * (`storageState`); a new user exists for one test, so they are logged in for that test only.
 */
type UserFixtures = {
  /**
   * Who the browser is logged in as when the test starts. None by default.
   * - A static user: `test.use({ user: 'alice' })`, for tests that only need someone logged in.
   * - `'new'`: a user created for this test and deleted after it, for tests that change the
   *   basket, orders or profile. Their orders still "submitted" are cancelled first, including
   *   ones placed through the web app. Needs the database settings in `.env`.
   */
  user: StaticUserKey | 'new' | undefined;
  /** Username and password of the user `user` logged the browser in as. Throws when no one is. */
  loggedInUser: Credentials;
  /**
   * Replaces the browser's session with a fresh login: a user from `testData.users.create()`, a
   * static one by key, or `loggedInUser` to switch back.
   */
  logInAs: (user: Credentials | StaticUserKey) => Promise<void>;
  /** Internal to `user: 'new'`, shared by `context` and `loggedInUser`. Specs use `loggedInUser`. */
  _newUser: TestUser | undefined;
};

type UserWorkerFixtures = {
  /** Logs users in to eShop's web app over HTTP. */
  identity: IdentityClient;
  /** Internal to static users: this worker's logged-in sessions, one per user, made on first use. */
  _sessions: SessionStore;
};

/**
 * Data a test creates and owns, cleaned up after it where eShop allows. Each member is an internal
 * fixture of its own, so Playwright cleans them up in dependency order and reports each failure
 * under its member. Asking for `testData` sets every member up, so a member creates nothing until
 * it's called, never depends on the browser, and gets anything expensive from a worker fixture.
 */
type TestData = {
  /** Creates uniquely named catalog items (`await testData.catalogItems.create({ price: 12.5 })`); all are deleted after the test. */
  catalogItems: {
    create(overrides?: Partial<NewCatalogItem>): Promise<CreatedCatalogItem>;
    /** Deletes an item now, through the Catalog API; teardown then skips it. */
    delete(item: CreatedCatalogItem): Promise<void>;
  };
  /**
   * Places orders through the Ordering API: `await testData.orders.place()` for the logged-in new
   * user, or `testData.orders.place({ buyer, lines: [{ price: 12.5, quantity: 2 }] })`. Each line
   * without an `item` gets a catalog item of its own from `catalogItems`. Placing an order empties
   * the buyer's bag, and the order leaves "submitted" by itself about a minute later (see
   * `placeOrder`).
   *
   * Nothing is deleted after the test: eShop can't delete orders. Every buyer is a user the test
   * owns and deletes, so the orders stay in orderingdb under a deleted user no other test sees.
   * Before the buyer is deleted, their orders still "submitted" are cancelled, so they never load
   * eShop's ordering pipeline (see `cancelSubmittedOrders`).
   */
  orders: {
    place(options?: { buyer?: TestUser; lines?: OrderLineSpec[] }): Promise<PlacedOrder>;
  };
  /**
   * More users for this test, in any project: no browser needed. Every user it creates is
   * deleted after the test, their orders still "submitted" cancelled first. Needs the database
   * settings in `.env`.
   */
  users: {
    /** Creates a user, not logged in, with the default profile address or the fields given. */
    create(address?: Partial<Address>): Promise<TestUser>;
  };
};

type DataFixtures = {
  testData: TestData;
  /** Internal members of `testData`. Specs use `testData`. */
  _catalogItems: TestData['catalogItems'];
  _orders: TestData['orders'];
  _users: TestData['users'];
};

/** One line of an order to place: an existing item, or a price for a new one. */
type OrderLineSpec = { quantity: number } & ({ item: CreatedCatalogItem } | { price?: number });

/** Two lines whose total (27.00) no single line can make. */
const DEFAULT_ORDER_LINES: OrderLineSpec[] = [{ price: 12.5, quantity: 1 }, { price: 7.25, quantity: 2 }];

/**
 * The credentials to call an API as: `who` when given (a user or a static key), otherwise the user
 * the `user` option logged in.
 */
function credentialsFor(who: Credentials | StaticUserKey | undefined, user: StaticUserKey | 'new' | undefined, newUser: TestUser | undefined): Credentials {
  if (typeof who === 'string') return staticCredentials(who);
  if (who !== undefined) return who;
  if (user === undefined) {
    throw new Error('No one is logged in to call the API as: set test.use({ user }), or use .as(user) or .anonymous()');
  }
  if (user !== 'new') return staticCredentials(user);
  if (!newUser) throw new Error("user is 'new' but no user was created");
  return newUser;
}

/**
 * Cleans up a user the test created: cancels their orders still "submitted" (see
 * `cancelSubmittedOrders`), then deletes them. Deletes the user even when cancelling fails, then
 * reports every failure.
 */
async function removeTestUser(db: DbClient, ordering: OrderingApiService, identity: IdentityClient, user: TestUser): Promise<void> {
  // The token is only fetched when there is an order to cancel.
  const asUser = ordering.withToken(() => identity.requestAccessToken(user, TOKEN_CLIENTS.ordering));
  const errors: unknown[] = [];
  // Cancelling logs the user in, so it comes first.
  await cancelSubmittedOrders(db.ordering, asUser, user).catch((error: unknown) => errors.push(error));
  await deleteTestUser(db.identity, user).catch((error: unknown) => errors.push(error));
  if (errors.length > 0) throw new AggregateError(errors, `${user.username} not fully cleaned up`);
}

export const test = base.extend<
  PageFixtures & ApiFixtures & UserFixtures & DataFixtures,
  ApiWorkerFixtures & DbWorkerFixtures & UserWorkerFixtures
>({
  // Pages
  homePage: pageFixture(HomePage),
  itemPage: pageFixture(ItemPage),
  cartPage: pageFixture(CartPage),
  checkoutPage: pageFixture(CheckoutPage),
  loginPage: pageFixture(LoginPage),
  ordersPage: pageFixture(OrdersPage),
  loggedOutPage: pageFixture(LoggedOutPage),
  accessDeniedPage: pageFixture(AccessDeniedPage),
  identityErrorPage: pageFixture(IdentityErrorPage),
  grantsPage: pageFixture(GrantsPage),

  // APIs
  catalogApi: [apiServiceFixture(CatalogApiService, env.catalogApiUrl), { scope: 'worker' }],
  _orderingApi: [apiServiceFixture(OrderingApiService, env.orderingApiUrl), { scope: 'worker', box: true }],
  orderingApi: async ({ _orderingApi, identity, user, _newUser }, use) => {
    // One token per user, fetched on the first call made as them and kept for the test.
    const tokens = new Map<string, Promise<string>>();
    const tokenFor = (who?: Credentials | StaticUserKey): Promise<string> => {
      const credentials = credentialsFor(who, user, _newUser);
      let token = tokens.get(credentials.username);
      if (!token) {
        token = identity.requestAccessToken(credentials, TOKEN_CLIENTS.ordering);
        tokens.set(credentials.username, token);
      }
      return token;
    };
    const as = (who?: Credentials | StaticUserKey) => _orderingApi.withToken(() => tokenFor(who));
    await use(Object.assign(as(), { as, anonymous: () => _orderingApi.withToken(undefined) }));
  },
  _webhooksApi: [apiServiceFixture(WebhooksApiService, env.webhooksApiUrl), { scope: 'worker', box: true }],
  webhooksApi: async ({ _webhooksApi, identity, user, _newUser }, use) => {
    // One token per user, fetched on the first call made as them and kept for the test.
    const tokens = new Map<string, Promise<string>>();
    const tokenFor = (who?: Credentials | StaticUserKey): Promise<string> => {
      const credentials = credentialsFor(who, user, _newUser);
      let token = tokens.get(credentials.username);
      if (!token) {
        token = identity.requestAccessToken(credentials, TOKEN_CLIENTS.webhooks);
        tokens.set(credentials.username, token);
      }
      return token;
    };
    const as = (who?: Credentials | StaticUserKey) => _webhooksApi.withToken(() => tokenFor(who));
    await use(Object.assign(as(), { as, anonymous: () => _webhooksApi.withToken(undefined) }));
    // Every subscription of a test-owned user the test called the API as is deleted after the test,
    // so eShop stops sending notifications to an address that has gone. Their token was fetched
    // during the test, so this works even when the user was deleted first. Static users are never
    // subscribed.
    const owned = [...tokens].filter(([username]) => !STATIC_USERNAMES.has(username));
    const results = await Promise.allSettled(owned.map(([username, token]) =>
      deleteAllSubscriptions(_webhooksApi.withToken(() => token), username)));
    const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
    if (errors.length > 0) throw new AggregateError(errors, `webhooksApi: subscriptions of ${errors.length} user(s) not deleted`);
  },
  webhookPartner: async ({}, use) => {
    const partner = await WebhookPartner.start();
    try {
      await use(partner);
    } finally {
      await partner.close();
    }
  },
  // Per test, not per worker: the context holds the sign-in a test's login sets. The storage is
  // set empty so a static user's saved Identity cookie never carries over.
  identityApi: async ({ playwright }, use) => {
    const requests: APIRequestContext[] = [];
    const newSession = async (session?: SessionState): Promise<IdentityApiService> => {
      const request = await playwright.request.newContext({ ignoreHTTPSErrors: true, storageState: session ?? { cookies: [], origins: [] } });
      requests.push(request);
      return new IdentityApiService(request, env.identityUrl, { webAppUrl: env.baseUrl, orderingSwaggerUi: TOKEN_CLIENTS.ordering });
    };
    await use(Object.assign(await newSession(), { newSession }));
    await Promise.all(requests.map(request => request.dispose()));
  },

  // Databases
  db: [async ({}, use) => {
    // Settings are read on first connect: every UI test depends on `db` through `user: 'new'`.
    const client = new DbClient(() => env.db);
    await use(client);
    await client.close();
  }, { scope: 'worker' }],

  // Users
  user: [undefined, { option: true }],
  // Static users only: the browser starts from the session this worker saved for them.
  storageState: async ({ user, _sessions, storageState }, use) => {
    await use(user === undefined || user === 'new' ? storageState : await _sessions.sessionFile(user, staticCredentials(user)));
  },
  _newUser: [async ({ user, db, _orderingApi, identity }, use) => {
    if (user !== 'new') {
      await use(undefined);
      return;
    }
    const newUser = await createTestUser(db.identity);
    try {
      await use(newUser);
    } finally {
      await removeTestUser(db, _orderingApi, identity, newUser);
    }
  }, { box: true }],
  // A new user exists for one test, so there is no saved session to start from: they are logged
  // in here, once the browser context exists.
  context: async ({ context, _newUser, identity }, use) => {
    if (_newUser) {
      const session = await identity.logIn(_newUser);
      await context.addCookies(session.cookies);
    }
    await use(context);
  },
  loggedInUser: async ({ user, _newUser }, use) => {
    if (user === undefined) {
      throw new Error("loggedInUser: no one is logged in; set test.use({ user: 'new' }) or a static user");
    }
    if (user !== 'new') {
      await use(staticCredentials(user));
      return;
    }
    if (!_newUser) throw new Error("loggedInUser: user is 'new' but no user was created");
    await use(_newUser);
  },
  logInAs: async ({ identity, context }, use) => {
    await use(async (user) => {
      const credentials = typeof user === 'string' ? staticCredentials(user) : user;
      await base.step(`Log in as ${credentials.username}`, async () => {
        const session = await identity.logIn(credentials);
        await context.clearCookies();
        await context.addCookies(session.cookies);
      });
    });
  },
  identity: [async ({ playwright }, use) => {
    await use(new IdentityClient(playwright.request, env.baseUrl));
  }, { scope: 'worker' }],
  _sessions: [async ({ identity }, use, workerInfo) => {
    await use(new SessionStore(identity, SESSION_DIR, workerInfo.parallelIndex, { maxAgeMs: SESSION_MAX_AGE_MS }));
  }, { scope: 'worker', box: true }],

  // Test data
  testData: async ({ _catalogItems, _orders, _users }, use) => {
    await use({ catalogItems: _catalogItems, orders: _orders, users: _users });
  },
  _catalogItems: [async ({ catalogApi }, use) => {
    const created: CreatedCatalogItem[] = [];
    await use({
      create: async (overrides = {}) => {
        const item = await createCatalogItem(catalogApi, overrides);
        created.push(item);
        return item;
      },
      delete: async (item) => {
        const index = created.findIndex(tracked => tracked.id === item.id);
        if (index === -1) {
          throw new Error(`testData.catalogItems.delete: item ${item.id} wasn't created by testData.catalogItems`);
        }
        await catalogApi.deleteItem(item.id);
        created.splice(index, 1);
      },
    });
    // Delete every item even when one fails, then report all the failures.
    const results = await Promise.allSettled(created.map(item => catalogApi.deleteItem(item.id)));
    const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
    if (errors.length > 0) throw new AggregateError(errors, `testData.catalogItems: ${errors.length} item(s) not deleted`);
  }, { box: true }],
  _orders: [async ({ orderingApi, _catalogItems, user, _newUser }, use) => {
    // One order at a time: two placed at once for the same buyer couldn't be told apart.
    let queue: Promise<unknown> = Promise.resolve();
    await use({
      place: ({ buyer, lines = DEFAULT_ORDER_LINES } = {}) => {
        const placing = queue.then(async () => {
          const owner = buyer ?? _newUser;
          if (!owner) {
            throw new Error(`testData.orders.place: needs a buyer the test owns and deletes, not ${user === undefined ? 'no user' : `static user "${user}"`}; ` +
              "set test.use({ user: 'new' }) or pass { buyer: await testData.users.create() }");
          }
          const ordered = await Promise.all(lines.map(async line => ({
            item: 'item' in line ? line.item : await _catalogItems.create(line.price === undefined ? {} : { price: line.price }),
            quantity: line.quantity,
          })));
          return placeOrder(orderingApi.as(owner), owner, ordered);
        });
        queue = placing.catch(() => undefined);
        return placing;
      },
    });
  }, { box: true }],
  _users: [async ({ db, _orderingApi, identity }, use) => {
    const created: TestUser[] = [];
    try {
      await use({
        create: async (address = {}) => {
          const user = await createTestUser(db.identity, address);
          created.push(user);
          return user;
        },
      });
    } finally {
      // Clean up every user even when one fails, then report all the failures.
      const results = await Promise.allSettled(created.map(user => removeTestUser(db, _orderingApi, identity, user)));
      const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
      if (errors.length > 0) throw new AggregateError(errors, `testData.users: ${errors.length} test user(s) not deleted`);
    }
  }, { box: true }],
});

export { expect };
export { claims } from '../test-tooling/scenarios/claims';
export { knownBug } from '../test-tooling/bugs/known-bug';
