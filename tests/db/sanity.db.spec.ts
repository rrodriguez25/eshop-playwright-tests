import { test, expect } from '../../fixtures/test';
import { probeWrite } from '../../helpers/db/health';
import { uniqueName } from '../../helpers/setup/unique';

// Whether each eShop database answers is checked before the suite, in tests/preflight.
test.describe('Database sanity', { tag: ['@suite', '@smoke'] }, () => {
  test('Database - A transaction reads back its own writes and rolls them back', async ({ db }) => {
    const value = uniqueName('write-probe');

    const result = await probeWrite(db.catalog, value);

    expect(result).toEqual({ inserted: 1, readBack: value });
  });
});
