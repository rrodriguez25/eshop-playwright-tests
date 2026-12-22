import { defineConfig, devices } from '@playwright/test';
import { env } from './config/env';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI && !env.seededFaults ? 2 : 0,
  workers: isCI ? 5 : undefined,
  reporter: isCI
    ? // list prints each test as it finishes, so the job's log shows progress while it runs.
      // allure-playwright writes each shard's results; only Regression's report job turns them into
      // the Allure report (docs/reporting.md).
      [
        ['list'],
        ['blob'],
        ['github'],
        ['./test-tooling/bugs/reporter.ts'],
        ['allure-playwright', { resultsDir: 'allure-results', detail: true, suiteTitle: false }],
      ]
    : [['list'], ['html', { open: 'never' }], ['./test-tooling/bugs/reporter.ts']],
  use: {
    baseURL: env.baseUrl,
    ignoreHTTPSErrors: true,
    // A seeded-faults run has no retries, so on-first-retry would record nothing; Loop B triages
    // its failures from their traces (docs/seeded-faults.md).
    trace: env.seededFaults ? 'retain-on-failure' : 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'api',
      testDir: './tests/api',
      dependencies: ['preflight'],
    },
    {
      name: 'db',
      testDir: './tests/db',
    },
    {
      // Checks run before the UI and API tests: every static user logs in, every eShop database
      // answers. No retries: each retry of a wrong password counts toward Identity's lockout of a
      // static user.
      name: 'preflight',
      testDir: './tests/preflight',
      testMatch: /.*\.preflight\.ts/,
      retries: 0,
    },
    {
      name: 'chromium',
      testDir: './tests/ui',
      dependencies: ['preflight'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
  ],
});
