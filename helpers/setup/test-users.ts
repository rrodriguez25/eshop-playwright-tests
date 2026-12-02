import { randomUUID } from 'node:crypto';
import { env } from '../../config/env';
import type { Database } from '../../db/database';
import { deleteIdentityUser, insertIdentityUser, type NewIdentityUser } from '../db/identity';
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
 * Redis and any orders in orderingdb, both keyed by `id`.
 */
export async function deleteTestUser(db: Database, user: TestUser): Promise<void> {
  await deleteIdentityUser(db, user.id);
}

/** A card expiry two years from now, as MM/YY. */
function cardExpiration(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String((date.getFullYear() + 2) % 100).padStart(2, '0');
  return `${month}/${year}`;
}
