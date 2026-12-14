import { expect, test } from '../../fixtures/test';

test.describe('Health', { tag: ['@catalog', '@smoke'] }, () => {
  test('Catalog - Health check reports healthy', async ({ catalogApi }) => {
    const status = await catalogApi.getHealthStatus();

    expect(status).toBe(200);
  });
});
