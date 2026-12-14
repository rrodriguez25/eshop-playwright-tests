import { expect, test } from '../../fixtures/test';
import { lockIdentityUser, touchIdentityUser } from '../../helpers/db/identity';
import { createTestUser, deleteTestUser } from '../../helpers/setup/test-users';

/** A promise and the function that resolves it. */
function signal(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => {};
  const promise = new Promise<void>(done => (resolve = done));
  return { promise, resolve };
}

test.describe('Database locking', { tag: '@suite' }, () => {
  test('Database - A write waiting on a locked row fails with a lock timeout', async ({ db }) => {
    const user = await createTestUser(db.identity);
    try {
      await db.identity.transaction(async tx => {
        await lockIdentityUser(tx, user.id);

        await expect(touchIdentityUser(db.identity, user.id)).rejects.toMatchObject({ code: '55P03' });
      });
    } finally {
      await deleteTestUser(db.identity, user);
    }
  });

  test('Database - A transaction that loses a deadlock is retried and commits', async ({ db }) => {
    const first = await createTestUser(db.identity);
    const second = await createTestUser(db.identity);
    try {
      const firstLocked = signal();
      const secondLocked = signal();
      let attempts = 0;

      // Each transaction locks one row, waits until the other has locked the other row, then
      // asks for it: a deadlock. Postgres aborts one; on its retry the signals are already set.
      const lockInOrder = (own: string, other: string, ownLocked: () => void, otherLocked: Promise<void>) =>
        db.identity.transaction(async tx => {
          attempts++;
          await lockIdentityUser(tx, own);
          ownLocked();
          await otherLocked;
          await lockIdentityUser(tx, other);
        });

      await Promise.all([
        lockInOrder(first.id, second.id, firstLocked.resolve, secondLocked.promise),
        lockInOrder(second.id, first.id, secondLocked.resolve, firstLocked.promise),
      ]);

      expect(attempts, 'two transactions plus one retry').toBe(3);
    } finally {
      await deleteTestUser(db.identity, first);
      await deleteTestUser(db.identity, second);
    }
  });
});
