import { expect, test } from '../../fixtures/test';

test.describe('Health', { tag: '@smoke' }, () => {
  test('reports healthy', async ({ catalogApi }) => {
    const status = await catalogApi.getHealthStatus();

    expect(status).toBe(200);
  });
});
