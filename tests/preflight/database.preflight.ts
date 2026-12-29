import { test, expect } from '../../fixtures/test';
import type { DatabaseKey } from '../../db/db-client';
import { DATABASES } from '../../db/db-client';
import { countRows, currentDatabase, migrationCount } from '../../helpers/db/health';

// Runs before the UI and API tests: if the suite can't reach eShop's databases, every test that
// creates data would fail for that one reason.

/** For each database, a table eShop always fills on startup, or none if it starts empty (ordering seeds nothing since eShop stopped storing card types). */
const seededTables: Record<DatabaseKey, { schema: string; table: string } | undefined> = {
  catalog: { schema: 'public', table: 'Catalog' },
  identity: { schema: 'public', table: 'AspNetUsers' },
  ordering: undefined,
  webhooks: undefined,
};

test.describe('Database connections', { tag: '@suite' }, () => {
  for (const key of Object.keys(DATABASES) as DatabaseKey[]) {
    test(`Database - Connects to ${DATABASES[key]} and reads data`, async ({ db }) => {
      const database = db.database(key);

      expect(await currentDatabase(database)).toBe(DATABASES[key]);
      expect(await migrationCount(database), 'EF migrations applied').toBeGreaterThan(0);

      const seeded = seededTables[key];
      if (seeded) {
        expect(await countRows(database, seeded.table, seeded.schema), `rows in ${seeded.table}`).toBeGreaterThan(0);
      }
    });
  }
});
