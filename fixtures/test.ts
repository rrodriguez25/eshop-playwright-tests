import { test as base, expect } from '@playwright/test';
import { ApiClient } from '../api/api-client';
import { CatalogApiService } from '../api/catalog-api-service';
import { OrderingApiService } from '../api/ordering-api-service';
import { IdentityClient, type Credentials } from '../auth/identity-client';
import { SessionStore } from '../auth/session-store';
import { env } from '../config/env';
import { SESSION_DIR } from '../config/paths';
import { DbClient } from '../db/db-client';
import { TOKEN_CLIENTS } from '../config/token-clients';
import { createCatalogItem, type CreatedCatalogItem } from '../helpers/api/catalog';
import { placeOrder, type PlacedOrder } from '../helpers/api/ordering';
import type { NewCatalogItem } from '../api/catalog-api-service';
import { staticCredentials, type StaticUserKey } from '../helpers/setup/static-users';
import { createTestUser, deleteTestUser, type TestUser } from '../helpers/setup/test-users';
import { CartPage } from '../pages/cart-page';
import { CheckoutPage } from '../pages/checkout-page';
import { HomePage } from '../pages/home-page';
import { LoginPage } from '../pages/login-page';
import { OrdersPage } from '../pages/orders-page';
import { ItemPage } from '../pages/item-page';
import { apiServiceFixture, pageFixture } from './factory';

/**
 * The web app's login cookie lasts 60 minutes (`SessionCookieLifetimeMinutes` in eShop's
 * `src/WebApp/Extensions/Extensions.cs`). A worker logs a user in again before a saved session
 * gets that old.
 */
const SESSION_MAX_AGE_MS = 50 * 60 * 1000;

/** One page object per screen, built on the test's page. */
type PageFixtures = {
  homePage: HomePage;
  itemPage: ItemPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  loginPage: LoginPage;
  ordersPage: OrdersPage;
};

/** eShop's APIs. */
type ApiFixtures = {
  api: ApiClient;
  /**
   * The Ordering API, called as the logged-in user: their token is fetched on first use and sent
   * with every call. `ordering.as(user)` calls it as another user (a created one, a static key, or
   * `loggedInUser`); `ordering.anonymous()` sends no token.
   */
  ordering: OrderingApiService & {
    as(user: Credentials | StaticUserKey): OrderingApiService;
    anonymous(): OrderingApiService;
  };
};

type ApiWorkerFixtures = {
  catalog: CatalogApiService;
  /** Internal: the Ordering API with no token, which `ordering` binds to a user. Specs use `ordering`. */
  orderingApi: OrderingApiService;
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
   *   basket, orders or profile. Needs the database settings in `.env`.
   */
  user: StaticUserKey | 'new' | undefined;
  /** Username and password of the user `user` logged the browser in as. Throws when no one is. */
  loggedInUser: Credentials;
  /**
   * More users for this test, in any project: no browser needed. Every user it creates is
   * deleted after the test. Needs the database settings in `.env`.
   */
  users: {
    /** Creates a user, not logged in. */
    create(): Promise<TestUser>;
  };
  /**
   * Replaces the browser's session with a fresh login: a user from `users.create()`, a static one
   * by key, or `loggedInUser` to switch back.
   */
  logInAs: (user: Credentials | StaticUserKey) => Promise<void>;
  /**
   * Internal to the API fixtures: access tokens for eShop's APIs, one per user, fetched on first
   * use and kept for the test; without a user, for the logged-in one. Specs call the API through
   * its fixture (`ordering`), which sends the token itself.
   */
  accessTokens: {
    ordering(user?: Credentials | StaticUserKey): Promise<string>;
  };
  /** Internal to `user: 'new'`, shared by `context` and `loggedInUser`. Specs use `loggedInUser`. */
  newUser: TestUser | undefined;
};

type UserWorkerFixtures = {
  /** Logs users in to eShop's web app over HTTP. */
  identity: IdentityClient;
  /** Internal to static users: this worker's logged-in sessions, one per user, made on first use. */
  sessions: SessionStore;
};

/** Data a test creates and owns, deleted after it. */
type DataFixtures = {
  /** A uniquely named catalog item created for this test and deleted after it. */
  catalogItem: CreatedCatalogItem;
  /** Creates uniquely named catalog items for this test (`await catalogItems.create({ price: 12.5 })`); all are deleted after it. */
  catalogItems: {
    create(overrides?: Partial<NewCatalogItem>): Promise<CreatedCatalogItem>;
    /** Deletes an item now, through the Catalog API; teardown then skips it. */
    delete(item: CreatedCatalogItem): Promise<void>;
  };
  /**
   * Places orders through the Ordering API: `await orders.place()` for the logged-in new user, or
   * `orders.place({ buyer, lines: [{ price: 12.5, quantity: 2 }] })`. Each line without an `item`
   * gets a catalog item of its own from `catalogItems`. Placing an order empties the buyer's bag,
   * and the order leaves "submitted" by itself about a minute later (see `placeOrder`).
   *
   * Nothing is deleted after the test: eShop can't delete orders. Every buyer is a user the test
   * owns and deletes, so the orders stay in orderingdb under a deleted user no other test sees.
   */
  orders: {
    place(options?: { buyer?: TestUser; lines?: OrderLineSpec[] }): Promise<PlacedOrder>;
  };
};

/** One line of an order to place: an existing item, or a price for a new one. */
type OrderLineSpec = { quantity: number } & ({ item: CreatedCatalogItem } | { price?: number });

/** Two lines whose total (27.00) no single line can make. */
const DEFAULT_ORDER_LINES: OrderLineSpec[] = [{ price: 12.5, quantity: 1 }, { price: 7.25, quantity: 2 }];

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

  // APIs
  api: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: env.apiUrl,
      ignoreHTTPSErrors: true,
    });
    await use(new ApiClient(context));
    await context.dispose();
  },
  catalog: [apiServiceFixture(CatalogApiService, env.catalogApiUrl), { scope: 'worker' }],
  orderingApi: [apiServiceFixture(OrderingApiService, env.orderingApiUrl), { scope: 'worker', box: true }],
  ordering: async ({ orderingApi, accessTokens }, use) => {
    const as = (who?: Credentials | StaticUserKey) => orderingApi.withToken(() => accessTokens.ordering(who));
    await use(Object.assign(as(), { as, anonymous: () => orderingApi.withToken(undefined) }));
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
  storageState: async ({ user, sessions, storageState }, use) => {
    await use(user === undefined || user === 'new' ? storageState : await sessions.sessionFile(user, staticCredentials(user)));
  },
  newUser: [async ({ user, db }, use) => {
    if (user !== 'new') {
      await use(undefined);
      return;
    }
    const newUser = await createTestUser(db.identity);
    try {
      await use(newUser);
    } finally {
      await deleteTestUser(db.identity, newUser);
    }
  }, { box: true }],
  // A new user exists for one test, so there is no saved session to start from: they are logged
  // in here, once the browser context exists.
  context: async ({ context, newUser, identity }, use) => {
    if (newUser) {
      const session = await identity.logIn(newUser);
      await context.addCookies(session.cookies);
    }
    await use(context);
  },
  loggedInUser: async ({ user, newUser }, use) => {
    if (user === undefined) {
      throw new Error("loggedInUser: no one is logged in; set test.use({ user: 'new' }) or a static user");
    }
    if (user !== 'new') {
      await use(staticCredentials(user));
      return;
    }
    if (!newUser) throw new Error("loggedInUser: user is 'new' but no user was created");
    await use(newUser);
  },
  users: async ({ db }, use) => {
    const created: TestUser[] = [];
    try {
      await use({
        create: async () => {
          const user = await createTestUser(db.identity);
          created.push(user);
          return user;
        },
      });
    } finally {
      // Delete every user even when one fails, then report all the failures.
      const results = await Promise.allSettled(created.map(user => deleteTestUser(db.identity, user)));
      const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
      if (errors.length > 0) throw new AggregateError(errors, `users: ${errors.length} test user(s) not deleted`);
    }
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
  accessTokens: [async ({ identity, user, newUser }, use) => {
    const tokens = new Map<string, Promise<string>>();
    const credentialsOf = (who: Credentials | StaticUserKey | undefined): Credentials => {
      if (typeof who === 'string') return staticCredentials(who);
      if (who !== undefined) return who;
      if (user === undefined) {
        throw new Error("No one is logged in to call the API as: set test.use({ user }), or use .as(user) or .anonymous()");
      }
      if (user !== 'new') return staticCredentials(user);
      if (!newUser) throw new Error("accessTokens: user is 'new' but no user was created");
      return newUser;
    };
    await use({
      ordering: (who) => {
        const credentials = credentialsOf(who);
        let token = tokens.get(credentials.username);
        if (!token) {
          token = identity.requestAccessToken(credentials, TOKEN_CLIENTS.ordering);
          tokens.set(credentials.username, token);
        }
        return token;
      },
    });
  }, { box: true }],
  identity: [async ({ playwright }, use) => {
    await use(new IdentityClient(playwright.request, env.baseUrl));
  }, { scope: 'worker' }],
  sessions: [async ({ identity }, use, workerInfo) => {
    await use(new SessionStore(identity, SESSION_DIR, workerInfo.parallelIndex, { maxAgeMs: SESSION_MAX_AGE_MS }));
  }, { scope: 'worker', box: true }],

  // Test data
  catalogItem: async ({ catalog }, use) => {
    const item = await createCatalogItem(catalog);
    await use(item);
    await catalog.deleteItem(item.id);
  },
  catalogItems: async ({ catalog }, use) => {
    const created: CreatedCatalogItem[] = [];
    await use({
      create: async (overrides = {}) => {
        const item = await createCatalogItem(catalog, overrides);
        created.push(item);
        return item;
      },
      delete: async (item) => {
        const index = created.findIndex(tracked => tracked.id === item.id);
        if (index === -1) {
          throw new Error(`catalogItems.delete: item ${item.id} wasn't created by catalogItems`);
        }
        await catalog.deleteItem(item.id);
        created.splice(index, 1);
      },
    });
    // Delete every item even when one fails, then report all the failures.
    const results = await Promise.allSettled(created.map(item => catalog.deleteItem(item.id)));
    const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
    if (errors.length > 0) throw new AggregateError(errors, `catalogItems: ${errors.length} item(s) not deleted`);
  },
  orders: async ({ ordering, catalogItems, user, newUser }, use) => {
    // One order at a time: two placed at once for the same buyer couldn't be told apart.
    let queue: Promise<unknown> = Promise.resolve();
    await use({
      place: ({ buyer, lines = DEFAULT_ORDER_LINES } = {}) => {
        const placing = queue.then(async () => {
          const owner = buyer ?? newUser;
          if (!owner) {
            throw new Error(`orders.place: needs a buyer the test owns and deletes, not ${user === undefined ? 'no user' : `static user "${user}"`}; ` +
              "set test.use({ user: 'new' }) or pass { buyer: await users.create() }");
          }
          const ordered = await Promise.all(lines.map(async line => ({
            item: 'item' in line ? line.item : await catalogItems.create(line.price === undefined ? {} : { price: line.price }),
            quantity: line.quantity,
          })));
          return placeOrder(ordering.as(owner), owner, ordered);
        });
        queue = placing.catch(() => undefined);
        return placing;
      },
    });
  },
});

export { expect };
export { claims } from '../test-tooling/scenarios/claims';
export { knownBug } from '../test-tooling/bugs/known-bug';
