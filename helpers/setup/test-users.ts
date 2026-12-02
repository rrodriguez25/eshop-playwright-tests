import { randomUUID } from 'node:crypto';
import { env } from '../../config/env';
import type { OrderingApiService } from '../../api/ordering-api-service';
import type { Database, Queryable } from '../../db/database';
import { deleteIdentityUser, insertIdentityUser, type NewIdentityUser } from '../db/identity';
import { findSubmittedOrderNumbers } from '../db/ordering';
import { uniqueName } from './unique';

/** A user created for one test. Logs in with `username` and `password`. */
export interface TestUser {
  id: string;
  username: string;
  password: string;
  email: string;
  name: string;
  lastName: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

/** A user's profile address: what the checkout form starts filled with. */
export type Address = Pick<TestUser, 'street' | 'city' | 'state' | 'zipCode' | 'country'>;

/** Every test user's address unless the test gives its own. */
const DEFAULT_ADDRESS: Address = { street: '1 Microsoft Way', city: 'Redmond', state: 'WA', zipCode: '98052', country: 'U.S.' };

/**
 * Creates a user that exists only for the calling test, for tests that change a user's basket,
 * orders or profile, or that need failed logins. eShop's Identity has no registration, so the user
 * is written to identitydb directly.
 *
 * The user logs in with the static users' shared `USER_PASSWORD`, so a person can sign in as any
 * user with one password. Every user gets the same profile address unless `address` replaces
 * some of its fields; a test that reads the address back gives values of its own.
 */
export async function createTestUser(db: Database, address: Partial<Address> = {}): Promise<TestUser> {
  const profile = { ...DEFAULT_ADDRESS, ...address };
  const username = uniqueName('test-user');
  const user: NewIdentityUser = {
    id: randomUUID(),
    userName: username,
    email: `${username}@example.com`,
    password: env.userPassword,
    phoneNumber: '4255550123',
    name: 'Test',
    lastName: 'Shopper',
    ...profile,
    cardHolderName: 'Test Shopper',
    cardNumber: 'XXXXXXXXXXXX4242',
    cardType: 1,
    securityNumber: '123',
    expiration: cardExpiration(),
  };
  await insertIdentityUser(db, user);
  return {
    id: user.id,
    username,
    password: user.password,
    email: user.email,
    name: user.name,
    lastName: user.lastName,
    street: user.street,
    city: user.city,
    state: user.state,
    zipCode: user.zipCode,
    country: user.country,
  };
}

/**
 * Deletes the user from Identity. What the user made in other services stays: their basket in
 * Redis and any orders in orderingdb, both keyed by `id`. Cancel their orders still "Submitted"
 * first, with `cancelSubmittedOrders`, while the user can still log in.
 */
export async function deleteTestUser(db: Database, user: TestUser): Promise<void> {
  await deleteIdentityUser(db, user.id);
}

/**
 * Cancels the user's orders still "Submitted", through the Ordering API, so they never enter
 * eShop's ordering pipeline. `ordering` must be called as the user (`orderingApi.as(user)`); it is
 * only called when there is an order to cancel. Cancels every one even when one fails, then throws
 * all the failures.
 *
 * Why: eShop's Ordering service handles one event at a time, and its stock-confirmed and paid
 * handlers each wait 10 s to simulate work (`src/Ordering.API/Application/Commands/
 * SetStockConfirmedOrderStatusCommandHandler.cs:22`, `SetPaidOrderStatusCommandHandler.cs:22`).
 * Every order left to run through costs about 20 s of that one queue, so a suite that leaves its
 * orders behind backs it up, and tests that wait for a status change time out. A cancelled order
 * is skipped when its grace period ends, and only the web app listens for the cancellation.
 */
export async function cancelSubmittedOrders(orderingDb: Queryable, ordering: OrderingApiService, user: TestUser): Promise<void> {
  const orderNumbers = await findSubmittedOrderNumbers(orderingDb, user.id);
  const results = await Promise.allSettled(orderNumbers.map(orderNumber => ordering.cancelOrder(orderNumber)));
  const errors = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));
  if (errors.length > 0) throw new AggregateError(errors, `cancelSubmittedOrders: ${errors.length} order(s) of ${user.username} not cancelled`);
}

/** A card expiry two years from now, as MM/YY. */
function cardExpiration(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String((date.getFullYear() + 2) % 100).padStart(2, '0');
  return `${month}/${year}`;
}
