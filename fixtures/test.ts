import { test as base, expect } from '@playwright/test';
import { ApiClient } from '../api/api-client';
import { CatalogApiService } from '../api/catalog-api-service';
import { OrderingApiService } from '../api/ordering-api-service';
import { IdentityClient, type Credentials } from '../auth/identity-client';
import { SessionStore } from '../auth/session-store';
import { env } from '../config/env';
import { SESSION_DIR } from '../config/paths';
import { DbClient } from '../db/db-client';
import { createCatalogItem, type CreatedCatalogItem } from '../helpers/api/catalog';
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
};

type ApiWorkerFixtures = {
  catalog: CatalogApiService;
  ordering: OrderingApiService;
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
   * More users for this test, and switching between them. Every user it creates is deleted after
   * the test. Needs the database settings in `.env` to create users.
   */
  users: {
    /** Creates a user, not logged in. */
    create(): Promise<TestUser>;
    /** Replaces the browser's session with a fresh login: another user, a static one by key, or the same user back. */
    logInAs(user: Credentials | StaticUserKey): Promise<void>;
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
};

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
  ordering: [apiServiceFixture(OrderingApiService, env.orderingApiUrl), { scope: 'worker' }],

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
  users: async ({ db, identity, context }, use) => {
    const created: TestUser[] = [];
    try {
      await use({
        create: async () => {
          const user = await createTestUser(db.identity);
          created.push(user);
          return user;
        },
        logInAs: async (user) => {
          const credentials = typeof user === 'string' ? staticCredentials(user) : user;
          await base.step(`Log in as ${credentials.username}`, async () => {
            const session = await identity.logIn(credentials);
            await context.clearCookies();
            await context.addCookies(session.cookies);
          });
        },
      });
    } finally {
      // Delete every user even when one fails, then report all the failures.
      const results = await Promise.allSettled(created.map(user => deleteTestUser(db.identity, user)));
      const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
      if (errors.length > 0) throw new AggregateError(errors, `users: ${errors.length} test user(s) not deleted`);
    }
  },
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
});

export { expect };
export { claims } from '../test-tooling/scenarios/claims';
export { knownBug } from '../test-tooling/bugs/known-bug';
