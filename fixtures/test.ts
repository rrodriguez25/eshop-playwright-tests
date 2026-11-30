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
import { staticUser, type StaticUserKey } from '../helpers/setup/static-users';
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

type TestFixtures = {
  homePage: HomePage;
  itemPage: ItemPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  loginPage: LoginPage;
  ordersPage: OrdersPage;
  api: ApiClient;
  /** A uniquely named catalog item created for this test and deleted after it. */
  catalogItem: CreatedCatalogItem;
  /** Creates uniquely named catalog items for this test (`await catalogItems.create({ price: 12.5 })`); all are deleted after it. */
  catalogItems: {
    create(overrides?: Partial<NewCatalogItem>): Promise<CreatedCatalogItem>;
    /** Deletes an item now, through the Catalog API; teardown then skips it. */
    delete(item: CreatedCatalogItem): Promise<void>;
  };
  /** The static user the browser is logged in as: `test.use({ user: 'alice' })`. None by default. */
  user: StaticUserKey | undefined;
  /**
   * A user created for this test, with the browser logged in as them; deleted after the test.
   * For tests that change the basket, orders or profile. Needs the database settings in `.env`.
   */
  testUser: TestUser;
  /** A second user created for this test, not logged in; deleted after the test. Log in as them with `switchUser`. */
  anotherTestUser: TestUser;
  /** Replaces the browser's session with a fresh login as `user`: to become another user, or to log the same user back in. */
  switchUser: (user: TestUser) => Promise<void>;
};

type WorkerFixtures = {
  catalog: CatalogApiService;
  ordering: OrderingApiService;
  db: DbClient;
  /** Logs users in to eShop's web app over HTTP. */
  identity: IdentityClient;
  /** Username and the shared `USER_PASSWORD` of a static user from `data/users.json`. */
  staticCredentials: (key: StaticUserKey) => Credentials;
  /** This worker's logged-in sessions, one per user, made on first use. */
  sessions: SessionStore;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  homePage: pageFixture(HomePage),
  itemPage: pageFixture(ItemPage),
  cartPage: pageFixture(CartPage),
  checkoutPage: pageFixture(CheckoutPage),
  loginPage: pageFixture(LoginPage),
  ordersPage: pageFixture(OrdersPage),
  user: [undefined, { option: true }],
  storageState: async ({ user, sessions, staticCredentials, storageState }, use) => {
    await use(user === undefined ? storageState : await sessions.sessionFile(user, staticCredentials(user)));
  },
  testUser: async ({ user, db, identity, context }, use) => {
    if (user !== undefined) {
      throw new Error(`testUser: this test is also logged in as static user "${user}"; use one or the other`);
    }
    const testUser = await createTestUser(db.identity, env.userPassword);
    try {
      const session = await identity.logIn(testUser);
      await context.addCookies(session.cookies);
      await use(testUser);
    } finally {
      await deleteTestUser(db.identity, testUser);
    }
  },
  anotherTestUser: async ({ db }, use) => {
    const anotherTestUser = await createTestUser(db.identity, env.userPassword);
    try {
      await use(anotherTestUser);
    } finally {
      await deleteTestUser(db.identity, anotherTestUser);
    }
  },
  switchUser: async ({ identity, context }, use) => {
    await use(async (user) => {
      const session = await identity.logIn(user);
      await context.clearCookies();
      await context.addCookies(session.cookies);
    });
  },
  api: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: env.apiUrl,
      ignoreHTTPSErrors: true,
    });
    await use(new ApiClient(context));
    await context.dispose();
  },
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
        await catalog.deleteItem(item.id);
        created.splice(created.indexOf(item), 1);
      },
    });
    for (const item of created) await catalog.deleteItem(item.id);
  },
  catalog: [apiServiceFixture(CatalogApiService, env.catalogApiUrl), { scope: 'worker' }],
  ordering: [apiServiceFixture(OrderingApiService, env.orderingApiUrl), { scope: 'worker' }],
  db: [async ({}, use) => {
    const client = new DbClient(env.db);
    await use(client);
    await client.close();
  }, { scope: 'worker' }],
  identity: [async ({ playwright }, use) => {
    await use(new IdentityClient(playwright.request, env.baseUrl));
  }, { scope: 'worker' }],
  staticCredentials: [async ({}, use) => {
    await use(key => ({ username: staticUser(key).username, password: env.userPassword }));
  }, { scope: 'worker' }],
  sessions: [async ({ identity }, use, workerInfo) => {
    await use(new SessionStore(identity, SESSION_DIR, workerInfo.parallelIndex, { maxAgeMs: SESSION_MAX_AGE_MS }));
  }, { scope: 'worker' }],
});

export { expect };
export { claims } from '../test-tooling/scenarios/claims';
export { knownBug } from '../test-tooling/bugs/known-bug';
